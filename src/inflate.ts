import { BitReader } from "./inflate/bits";
import { buildDecoder, fail, type Decoder } from "./inflate/huffman";

const STORED = 0;
const FIXED = 1;
const DYNAMIC = 2;

const END_OF_BLOCK = 256;
/** The order in which a block gives the lengths of the codes that encode the lengths of its codes. */
const CODE_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

/** Symbols that stand for a range of values: `base` plus the number in the next `extra` bits. */
interface Ranges {
  base: Uint16Array;
  extra: Uint8Array;
}

interface Codes {
  literals: Decoder;
  distances: Decoder;
}

interface Output {
  bytes: Uint8Array<ArrayBuffer>;
  length: number;
}

function buildRanges(first: number, extra: Uint8Array): Ranges {
  const base = new Uint16Array(extra.length);
  let next = first;
  extra.forEach((bits, symbol) => {
    base[symbol] = next;
    next += 1 << bits;
  });
  return { base, extra };
}

function buildLengths(): Ranges {
  const lengths = buildRanges(3, new Uint8Array(29).map((_, i) => (i < 8 ? 0 : (i >> 2) - 1)));
  // The longest match has a symbol of its own
  lengths.base[28] = 258;
  lengths.extra[28] = 0;
  return lengths;
}

const FIXED_CODES: Codes = {
  literals: buildDecoder(new Uint8Array(288).fill(8).fill(9, 144, 256).fill(7, 256, 280)),
  distances: buildDecoder(new Uint8Array(30).fill(5)),
};
const LENGTHS = buildLengths();
const DISTANCES = buildRanges(1, new Uint8Array(30).map((_, i) => (i < 4 ? 0 : (i >> 1) - 1)));

function readCodeLengthDecoder(reader: BitReader): Decoder {
  const lengths = new Uint8Array(CODE_ORDER.length);
  const count = reader.bits(4) + 4;
  for (const symbol of CODE_ORDER.slice(0, count)) lengths[symbol] = reader.bits(3);
  return buildDecoder(lengths);
}

/** How many times a repetition symbol repeats. */
function repetitions(reader: BitReader, symbol: number): number {
  if (symbol === 16) return 3 + reader.bits(2);
  return symbol === 17 ? 3 + reader.bits(3) : 11 + reader.bits(7);
}

function readCodeLengths(reader: BitReader, decoder: Decoder, total: number): Uint8Array {
  const lengths = new Uint8Array(total);
  let at = 0;
  while (at < total) {
    const symbol = reader.symbol(decoder);
    if (symbol < 16) {
      lengths[at++] = symbol;
      continue;
    }
    if (symbol === 16 && !at) fail();
    const end = at + repetitions(reader, symbol);
    if (end > total) fail();
    if (symbol === 16) lengths.fill(lengths[at - 1], at, end);
    at = end;
  }
  return lengths;
}

function readCodes(reader: BitReader): Codes {
  const literalCount = reader.bits(5) + 257;
  const total = literalCount + reader.bits(5) + 1;
  const lengths = readCodeLengths(reader, readCodeLengthDecoder(reader), total);
  return {
    literals: buildDecoder(lengths.subarray(0, literalCount)),
    distances: buildDecoder(lengths.subarray(literalCount)),
  };
}

function copyStored(reader: BitReader, output: Output): void {
  reader.bytes(0);
  const length = reader.bits(16);
  if ((reader.bits(16) ^ length) !== 0xffff || output.length + length > output.bytes.length) fail();
  output.bytes.set(reader.bytes(length), output.length);
  output.length += length;
}

function readRange(reader: BitReader, { base, extra }: Ranges, symbol: number): number {
  return symbol < base.length ? base[symbol] + reader.bits(extra[symbol]) : fail();
}

function inflateBlock(reader: BitReader, { literals, distances }: Codes, output: Output): void {
  const { bytes } = output;
  let at = output.length;
  for (let symbol = reader.symbol(literals); symbol !== END_OF_BLOCK; symbol = reader.symbol(literals)) {
    if (symbol < END_OF_BLOCK) {
      if (at === bytes.length) fail();
      bytes[at++] = symbol;
      continue;
    }
    const end = at + readRange(reader, LENGTHS, symbol - END_OF_BLOCK - 1);
    let from = at - readRange(reader, DISTANCES, reader.symbol(distances));
    if (from < 0 || end > bytes.length) fail();
    while (at < end) bytes[at++] = bytes[from++];
  }
  output.length = at;
}

function readBlock(reader: BitReader, output: Output): void {
  const type = reader.bits(2);
  if (type === STORED) copyStored(reader, output);
  else if (type === FIXED) inflateBlock(reader, FIXED_CODES, output);
  else if (type === DYNAMIC) inflateBlock(reader, readCodes(reader), output);
  else fail();
}

/** Raw DEFLATE. `size` is the exact length of the result: never more memory than that is used. */
export function inflateSync(source: Uint8Array, size: number): Uint8Array<ArrayBuffer> {
  const reader = new BitReader(source);
  const output: Output = { bytes: new Uint8Array(size), length: 0 };
  let isLast = false;
  while (!isLast) {
    isLast = reader.bits(1) === 1;
    readBlock(reader, output);
    if (reader.isPastEnd()) fail();
  }
  return output.length === size ? output.bytes : fail();
}

/** Reads a stream that has to give exactly `size` bytes. */
async function collect(stream: ReadableStream<Uint8Array>, size: number): Promise<Uint8Array<ArrayBuffer>> {
  const reader = stream.getReader();
  const bytes = new Uint8Array(size);
  let length = 0;
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
    if (length + chunk.value.length > size) {
      reader.cancel().catch(() => {});
      fail();
    }
    bytes.set(chunk.value, length);
    length += chunk.value.length;
  }
  return length === size ? bytes : fail();
}

/** The browser's own inflate; its output is checked against `size` while it arrives. */
export async function inflateNative(source: Uint8Array<ArrayBuffer>, size: number): Promise<Uint8Array<ArrayBuffer>> {
  const { readable, writable } = new DecompressionStream("deflate-raw");
  const writer = writable.getWriter();
  // Errors also reach the reader, which is where they are handled
  writer.write(source).catch(() => {});
  writer.close().catch(() => {});
  return collect(readable, size);
}
