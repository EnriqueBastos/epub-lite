const GLYPHS = {
  A: "010101111101101", B: "110101110101110", C: "011100100100011", D: "110101101101110", E: "111100110100111",
  F: "111100110100100", G: "011100101101011", H: "101101111101101", I: "111010010010111", J: "001001001101010",
  K: "101101110101101", L: "100100100100111", M: "101111111101101", N: "110101101101101", O: "010101101101010",
  P: "110101110100100", Q: "010101101110011", R: "110101110101101", S: "011100010001110", T: "111010010010010",
  U: "101101101101111", V: "101101101101010", W: "101101111111101", X: "101101010101101", Y: "101101010010010",
  Z: "111001010100111", 0: "111101101101111", 1: "010110010010111", 2: "110001010100111", 3: "110001010001110",
  4: "101101111001001", 5: "111100110001110", 6: "011100110101010", 7: "111001010010010", 8: "010101010101010",
  9: "010101011001110",
};

const ROWS = 5;
const COLUMNS = 3;
const PIXEL_WIDTH = 160;
const PIXEL_HEIGHT = 140;
const SIDE_BEARING = 40;
const ADVANCE = 640;
const UNITS_PER_EM = 1000;
const ASCENT = 800;
const DESCENT = -200;
const CAP_HEIGHT = ROWS * PIXEL_HEIGHT;
const FIRST_CHAR = 32;
const LAST_CHAR = 122;
const MISSING_GLYPH = 0;
const SPACE_GLYPH = 1;
const EMPTY_GLYPHS = 2;
const TABLE_RECORD_SIZE = 16;
const FILE_HEADER_SIZE = 12;
const NAME_RECORD_SIZE = 12;
const FILE_CHECKSUM = 0xb1b0afba;
const CHECKSUM_OFFSET_IN_HEAD = 8;

class Writer {
  bytes = [];

  u8(...values) {
    this.bytes.push(...values.map((value) => value & 255));
    return this;
  }

  u16(...values) {
    return this.u8(...values.flatMap((value) => [value >> 8, value]));
  }

  u32(...values) {
    return this.u16(...values.flatMap((value) => [value >>> 16, value & 0xffff]));
  }

  get buffer() {
    return Buffer.from(this.bytes);
  }
}

const padded = (buffer) => Buffer.concat([buffer, Buffer.alloc((4 - (buffer.length % 4)) % 4)]);

function pixelOrigins(bitmap) {
  const filled = [...bitmap].flatMap((bit, i) => (bit === "1" ? [i] : []));
  return filled.map((i) => [(i % COLUMNS) * PIXEL_WIDTH + SIDE_BEARING, (ROWS - 1 - Math.floor(i / COLUMNS)) * PIXEL_HEIGHT]);
}

const squareAt = ([x, y]) => [[x, y], [x, y + PIXEL_HEIGHT], [x + PIXEL_WIDTH, y + PIXEL_HEIGHT], [x + PIXEL_WIDTH, y]];

const deltas = (values) => values.map((value, i) => value - (i ? values[i - 1] : 0));

function drawGlyph(bitmap) {
  const origins = pixelOrigins(bitmap);
  const points = origins.flatMap(squareAt);
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const left = Math.min(...xs);
  const lastPoints = origins.map((_, i) => i * 4 + 3);
  const instructions = 0;
  const data = new Writer()
    .u16(origins.length, left, Math.min(...ys), Math.max(...xs), Math.max(...ys), ...lastPoints, instructions)
    .u8(...points.map(() => 1))
    .u16(...deltas(xs), ...deltas(ys)).buffer;
  return { data: padded(data), points: points.length, contours: origins.length, left };
}

function glyphOf(code, letters) {
  if (code === FIRST_CHAR) return SPACE_GLYPH;
  const index = letters.indexOf(String.fromCharCode(code).toUpperCase());
  return index < 0 ? MISSING_GLYPH : index + EMPTY_GLYPHS;
}

function cmapTable(letters) {
  const glyphs = Array.from({ length: LAST_CHAR - FIRST_CHAR + 1 }, (_, i) => glyphOf(FIRST_CHAR + i, letters));
  const subtable = new Writer().u16(4, 32 + glyphs.length * 2, 0, 4, 4, 1, 0, LAST_CHAR, 0xffff, 0, FIRST_CHAR, 0xffff, 0, 1, 4, 0, ...glyphs);
  return Buffer.concat([new Writer().u16(0, 1, 3, 1).u32(12).buffer, subtable.buffer]);
}

function nameTable(family) {
  const texts = [family, "Regular", `${family} 1`, family, "Version 1.0", family.replace(/\W/g, "")].map((text) => Buffer.from(text, "utf16le").swap16());
  const table = new Writer().u16(0, texts.length, 6 + NAME_RECORD_SIZE * texts.length);
  let offset = 0;
  texts.forEach((text, i) => {
    table.u16(3, 1, 0x409, i + 1, text.length, offset);
    offset += text.length;
  });
  return Buffer.concat([table.buffer, ...texts]);
}

function locaTable(glyphs) {
  const offsets = [0];
  for (const glyph of glyphs) offsets.push(offsets[offsets.length - 1] + glyph.length);
  return new Writer().u32(...offsets).buffer;
}

const os2Table = () => new Writer()
  .u16(4, ADVANCE, 400, 5, 0, 650, CAP_HEIGHT, 0, 140, 650, CAP_HEIGHT, 0, 480, 50, 300, 0)
  .u8(...Array(10).fill(0))
  .u32(1, 0, 0, 0)
  .u8(32, 32, 32, 32)
  .u16(0x40, FIRST_CHAR, LAST_CHAR, CAP_HEIGHT, DESCENT, 0, ASCENT, -DESCENT)
  .u32(1, 0)
  .u16(500, CAP_HEIGHT, 0, FIRST_CHAR, 1).buffer;

const headTable = () => new Writer()
  .u16(1, 0, 1, 0)
  .u32(0, 0x5f0f3cf5)
  .u16(0x0b, UNITS_PER_EM)
  .u32(0, 0xc0000000, 0, 0xc0000000)
  .u16(0, 0, 600, CAP_HEIGHT, 0, 8, 2, 1, 0).buffer;

function buildTables(family) {
  const letters = Object.keys(GLYPHS).sort();
  const drawn = letters.map((letter) => drawGlyph(GLYPHS[letter]));
  const glyphs = [...Array(EMPTY_GLYPHS).fill(Buffer.alloc(0)), ...drawn.map(({ data }) => data)];
  const bearings = [...Array(EMPTY_GLYPHS).fill(0), ...drawn.map(({ left }) => left)];
  const most = (key) => Math.max(...drawn.map((glyph) => glyph[key]));
  return {
    "OS/2": os2Table(),
    cmap: cmapTable(letters),
    glyf: Buffer.concat(glyphs),
    head: headTable(),
    hhea: new Writer().u16(1, 0, ASCENT, DESCENT, 0, ADVANCE, 0, 0, 600, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length).buffer,
    hmtx: new Writer().u16(...bearings.flatMap((bearing) => [ADVANCE, bearing])).buffer,
    loca: locaTable(glyphs),
    maxp: new Writer().u16(1, 0, glyphs.length, most("points"), most("contours"), 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0).buffer,
    name: nameTable(family),
    post: new Writer().u32(0x00030000, 0).u16(-100, 50).u32(1, 0, 0, 0, 0).buffer,
  };
}

function checksum(buffer) {
  const words = padded(buffer);
  let sum = 0;
  for (let i = 0; i < words.length; i += 4) sum = (sum + words.readUInt32BE(i)) >>> 0;
  return sum;
}

function fileHeader(tableCount) {
  const power = Math.floor(Math.log2(tableCount));
  const searchRange = TABLE_RECORD_SIZE * 2 ** power;
  return new Writer().u32(0x00010000).u16(tableCount, searchRange, power, tableCount * TABLE_RECORD_SIZE - searchRange);
}

/**
 * A 3x5 pixel font as a TrueType file, drawn here so that the repository carries no font licence. All its characters
 * are equally wide, so the width of a line tells whether the font was used.
 */
export function pixelFont(family = "Pixel Fixture") {
  const tables = Object.entries(buildTables(family));
  const directory = fileHeader(tables.length);
  const offsets = {};
  let offset = FILE_HEADER_SIZE + tables.length * TABLE_RECORD_SIZE;
  for (const [tag, data] of tables) {
    offsets[tag] = offset;
    directory.u8(...Buffer.from(tag, "latin1")).u32(checksum(data), offset, data.length);
    offset += padded(data).length;
  }
  const file = Buffer.concat([directory.buffer, ...tables.map(([, data]) => padded(data))]);
  file.writeUInt32BE((FILE_CHECKSUM - checksum(file)) >>> 0, offsets.head + CHECKSUM_OFFSET_IN_HEAD);
  return file;
}
