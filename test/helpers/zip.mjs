import { crc32, deflateRawSync } from "node:zlib";

const LOCAL_HEADER = 0x04034b50;
const DATA_DESCRIPTOR = 0x08074b50;
const CENTRAL_HEADER = 0x02014b50;
const END_OF_DIRECTORY = 0x06054b50;
const VERSION = 20;
const STORED = 0;
const DEFLATED = 8;
const UTF8_NAME = 0x800;
const SIZES_AFTER_DATA = 8;
const DOS_TIME = 0;
const DOS_DATE = ((2024 - 1980) << 9) | (1 << 5) | 1;

const FIELD_SIZES = { S: 2, L: 4 };

/** Writes little-endian fields: `S` for 16 bits, `L` for 32. */
function pack(format, values) {
  const types = [...format];
  const out = Buffer.alloc(types.reduce((size, type) => size + FIELD_SIZES[type], 0));
  types.reduce((at, type, i) => (type === "S" ? out.writeUInt16LE(values[i], at) : out.writeUInt32LE(values[i], at)), 0);
  return out;
}

function prepare(file, { descriptors }) {
  const data = Buffer.from(file.data);
  const packed = file.store ? data : deflateRawSync(data, { level: 9 });
  const isStreamed = !!descriptors && !file.store;
  return {
    name: Buffer.from(file.name, "utf8"),
    packed,
    isStreamed,
    flags: UTF8_NAME | (isStreamed ? SIZES_AFTER_DATA : 0),
    method: file.store ? STORED : DEFLATED,
    sizes: [crc32(data), packed.length, data.length],
  };
}

function localEntry({ name, packed, isStreamed, flags, method, sizes }) {
  const header = pack("LSSSSSLLLSS", [LOCAL_HEADER, VERSION, flags, method, DOS_TIME, DOS_DATE, ...(isStreamed ? [0, 0, 0] : sizes), name.length, 0]);
  const descriptor = isStreamed ? pack("LLLL", [DATA_DESCRIPTOR, ...sizes]) : Buffer.alloc(0);
  return Buffer.concat([header, name, packed, descriptor]);
}

function centralEntry({ name, flags, method, sizes }, offset) {
  const header = pack("LSSSSSSLLLSSSSSLL", [CENTRAL_HEADER, VERSION, VERSION, flags, method, DOS_TIME, DOS_DATE, ...sizes, name.length, 0, 0, 0, 0, 0, offset]);
  return Buffer.concat([header, name]);
}

function endRecord({ count, size, offset, comment }) {
  const text = Buffer.from(comment, "utf8");
  return Buffer.concat([pack("LSSSSLLS", [END_OF_DIRECTORY, 0, 0, count, count, size, offset, text.length]), text]);
}

/**
 * @param {{ name: string, data: string | Uint8Array, store?: boolean }[]} files
 * @param {{ descriptors?: boolean, comment?: string }} [options] `descriptors` writes sizes after the data, as streaming
 * zippers do: readers that trust the local header instead of the central directory break on those
 * @returns {Buffer}
 */
export function zip(files, { descriptors = false, comment = "" } = {}) {
  const entries = files.map((file) => prepare(file, { descriptors }));
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const entry of entries) {
    const local = localEntry(entry);
    locals.push(local);
    centrals.push(centralEntry(entry, offset));
    offset += local.length;
  }
  const directory = Buffer.concat(centrals);
  return Buffer.concat([...locals, directory, endRecord({ count: files.length, size: directory.length, offset, comment })]);
}
