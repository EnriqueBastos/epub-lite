import { crc32, deflateSync, inflateSync } from "node:zlib";

const SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const CHUNK_OVERHEAD = 12;
const BIT_DEPTH = 8;
const RGB = 2;
const CHANNELS = { 2: 3, 6: 4 };
const ESSENTIAL_CHUNKS = ["IHDR", "PLTE", "IDAT", "IEND"];

function writeChunk(type, data) {
  const out = Buffer.alloc(CHUNK_OVERHEAD + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "latin1");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

function* readChunks(png) {
  for (let at = SIGNATURE.length; at < png.length; ) {
    const length = png.readUInt32BE(at);
    const end = at + CHUNK_OVERHEAD + length;
    yield { type: png.toString("latin1", at + 4, at + 8), data: png.subarray(at + 8, at + 8 + length), whole: png.subarray(at, end) };
    at = end;
  }
}

function header(width, height) {
  const out = Buffer.alloc(13);
  out.writeUInt32BE(width, 0);
  out.writeUInt32BE(height, 4);
  out[8] = BIT_DEPTH;
  out[9] = RGB;
  return out;
}

function paintRow(width, y, paint) {
  const row = Buffer.alloc(1 + width * CHANNELS[RGB]);
  for (let x = 0; x < width; x++) row.set(paint(x, y), 1 + x * CHANNELS[RGB]);
  return row;
}

/** Encodes an RGB image; `paint(x, y)` returns [r, g, b]. */
function encode(width, height, paint) {
  const rows = Array.from({ length: height }, (_, y) => paintRow(width, y, paint));
  return Buffer.concat([SIGNATURE, writeChunk("IHDR", header(width, height)), writeChunk("IDAT", deflateSync(Buffer.concat(rows), { level: 9 })), writeChunk("IEND", Buffer.alloc(0))]);
}

const FRAME_COLOR = [30, 30, 40];
const SUN_COLOR = [250, 225, 150];

const skyColor = (seed) => [90 + ((seed * 53) % 120), 140 + ((seed * 31) % 90), 200 - ((seed * 17) % 90)];

const landColor = (seed) => [70 + ((seed * 41) % 110), 110 + ((seed * 23) % 80), 60 + ((seed * 61) % 80)];

const ridgeAt = (across, seed) => 0.6 + 0.12 * Math.sin(across * 7 + seed) + 0.05 * Math.sin(across * 19 + seed * 2);

/** A landscape. Its dark frame touches all four edges, so any cropping shows. */
export function picture(width, height, seed) {
  const sky = skyColor(seed);
  const land = landColor(seed);
  const shortSide = Math.min(width, height);
  const frame = Math.max(3, Math.round(shortSide / 60));
  const sun = { x: width * (0.25 + ((seed * 7) % 50) / 100), y: height * 0.3, radius: shortSide * 0.12 };
  const isFrame = (x, y) => x < frame || y < frame || x >= width - frame || y >= height - frame;
  return encode(width, height, (x, y) => {
    if (isFrame(x, y)) return FRAME_COLOR;
    if (Math.hypot(x - sun.x, y - sun.y) < sun.radius) return SUN_COLOR;
    const ridge = height * ridgeAt(x / width, seed);
    if (y < ridge) return sky.map((value) => Math.min(255, Math.round(value + (y / height) * 60)));
    return land.map((value) => Math.round(value * (1 - ((y - ridge) / height) * 0.8)));
  });
}

function paeth(left, up, corner) {
  const estimate = left + up - corner;
  const [toLeft, toUp, toCorner] = [left, up, corner].map((value) => Math.abs(estimate - value));
  if (toLeft <= toUp && toLeft <= toCorner) return left;
  return toUp <= toCorner ? up : corner;
}

const PREDICTORS = [() => 0, (left) => left, (left, up) => up, (left, up) => (left + up) >> 1, paeth];

function unfilterRow(row, above, channels) {
  const predict = PREDICTORS[row[0]];
  const out = Buffer.alloc(row.length - 1);
  for (let i = 0; i < out.length; i++) {
    const hasLeft = i >= channels;
    out[i] = row[1 + i] + predict(hasLeft ? out[i - channels] : 0, above[i], hasLeft ? above[i - channels] : 0);
  }
  return out;
}

function unfilter(raw, stride, channels) {
  const rows = [];
  let above = Buffer.alloc(stride);
  for (let at = 0; at < raw.length; at += stride + 1) {
    above = unfilterRow(raw.subarray(at, at + stride + 1), above, channels);
    rows.push(above);
  }
  return Buffer.concat(rows);
}

/** Decodes the 8-bit RGB and RGBA files that browser screenshots are. */
export function decode(png) {
  const chunks = [...readChunks(png)];
  const { data } = chunks.find(({ type }) => type === "IHDR");
  const [width, height, channels] = [data.readUInt32BE(0), data.readUInt32BE(4), CHANNELS[data[9]]];
  const isInterlaced = data[12] !== 0;
  if (data[8] !== BIT_DEPTH || !channels || isInterlaced) throw new Error("Unsupported PNG");
  const packed = Buffer.concat(chunks.filter(({ type }) => type === "IDAT").map((chunk) => chunk.data));
  return { width, height, channels, pixels: unfilter(inflateSync(packed), width * channels, channels) };
}

/** Drops every ancillary chunk, so the file says nothing but its pixels. */
export const strip = (png) => Buffer.concat([SIGNATURE, ...[...readChunks(png)].filter(({ type }) => ESSENTIAL_CHUNKS.includes(type)).map(({ whole }) => whole)]);
