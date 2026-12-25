import { DIRECTORY_ENTRY, END, END_64, END_64_LOCATOR, isRecord, partOf, readRecord, readView, sizeOf, zipError, type ZipSource } from "./source";

export interface ZipEntry {
  name: string;
  /** Uncompressed. */
  size: number;
  compressedSize: number;
  method: number;
  offset: number;
  encrypted: boolean;
}

interface DirectoryEnd {
  position: number;
  size: number;
  offset: number;
}

/** The end record is followed by a comment of up to 64 KB; further back only for files with bytes added at the end. */
const REACHES = [0x10000 + END.size, 2 ** 22];
/** The comment may hold the mark by chance, not this often. */
const MAX_CANDIDATES = 100;
/** What a 32 bit field says when its value is in the ZIP64 extra field. */
const TOO_BIG = 0xffffffff;
const ZIP64_FIELD = 1;

const uint64 = (view: DataView, at: number): number => Number(view.getBigUint64(at, true));

async function readEnd(source: ZipSource, position: number): Promise<DirectoryEnd> {
  const record = (await readRecord(source, position, END))!;
  return { position, size: record.getUint32(12, true), offset: record.getUint32(16, true) };
}

/** The end record of a ZIP64 file, which a locator just before the normal one points to. */
async function readEnd64(source: ZipSource, end: number): Promise<DirectoryEnd | undefined> {
  const locatorPosition = end - END_64_LOCATOR.size;
  const locator = await readRecord(source, locatorPosition, END_64_LOCATOR);
  if (!locator) return undefined;
  // The second guess is for files with something put before them, which makes the first one wrong
  for (const position of [uint64(locator, 8), locatorPosition - END_64.size]) {
    const record = await readRecord(source, position, END_64);
    if (record) return { position, size: uint64(record, 40), offset: uint64(record, 48) };
  }
  return undefined;
}

/** If something was put before the file every offset is off by the same amount. undefined if there is no directory. */
async function findShift(source: ZipSource, { position, size, offset }: DirectoryEnd): Promise<number | undefined> {
  if (await readRecord(source, offset, DIRECTORY_ENTRY)) return 0;
  const actual = position - size;
  return (await readRecord(source, actual, DIRECTORY_ENTRY)) ? actual - offset : undefined;
}

function findExtraField(extra: DataView, id: number): DataView | undefined {
  let at = 0;
  while (at + 4 <= extra.byteLength) {
    const start = at + 4;
    const end = start + extra.getUint16(at + 2, true);
    if (extra.getUint16(at, true) === id) return partOf(extra, start, Math.min(end, extra.byteLength));
    at = end;
  }
  return undefined;
}

/** Values that do not fit in 32 bits are in an extra field, only those and in this order. */
function readZip64Values(entry: ZipEntry, extra: DataView): void {
  const field = findExtraField(extra, ZIP64_FIELD);
  let at = 0;
  for (const key of ["size", "compressedSize", "offset"] as const) {
    if (entry[key] !== TOO_BIG || !field || at + 8 > field.byteLength) continue;
    entry[key] = uint64(field, at);
    at += 8;
  }
}

const decoder = new TextDecoder();

const readName = (name: DataView): string =>
  decoder
    .decode(name)
    .replace(/\\/g, "/")
    .replace(/^(\.?\/)+/, "");

function readEntry(record: DataView, nameEnd: number, extraEnd: number): ZipEntry {
  const entry: ZipEntry = {
    name: readName(partOf(record, DIRECTORY_ENTRY.size, nameEnd)),
    size: record.getUint32(24, true),
    compressedSize: record.getUint32(20, true),
    method: record.getUint16(10, true),
    offset: record.getUint32(42, true),
    encrypted: (record.getUint16(8, true) & 1) === 1,
  };
  readZip64Values(entry, partOf(record, nameEnd, extraEnd));
  return entry;
}

function parseDirectory(view: DataView): ZipEntry[] {
  const entries: ZipEntry[] = [];
  let at = 0;
  while (isRecord(view, at, DIRECTORY_ENTRY)) {
    const record = partOf(view, at);
    const nameEnd = DIRECTORY_ENTRY.size + record.getUint16(28, true);
    const extraEnd = nameEnd + record.getUint16(30, true);
    if (extraEnd > record.byteLength) throw zipError("the directory is cut");
    entries.push(readEntry(record, nameEnd, extraEnd));
    at += extraEnd + record.getUint16(32, true);
  }
  return entries;
}

/** undefined if what looks like an end record at that position is not one. */
async function readEntries(source: ZipSource, position: number): Promise<ZipEntry[] | undefined> {
  const end = (await readEnd64(source, position)) ?? (await readEnd(source, position));
  if (end.size > end.position) return undefined;
  if (!end.size) return [];
  const shift = await findShift(source, end);
  if (shift === undefined) return undefined;
  const start = end.offset + shift;
  const entries = parseDirectory(await readView(source, start, start + end.size));
  for (const entry of entries) entry.offset += shift;
  return entries;
}

async function searchFrom(source: ZipSource, start: number): Promise<ZipEntry[] | undefined> {
  const tail = await readView(source, start, sizeOf(source));
  let candidates = 0;
  for (let at = tail.byteLength - END.size; at >= 0 && candidates < MAX_CANDIDATES; at--) {
    if (!isRecord(tail, at, END)) continue;
    candidates++;
    const entries = await readEntries(source, start + at);
    if (entries) return entries;
  }
  return undefined;
}

export async function readDirectory(source: ZipSource): Promise<ZipEntry[]> {
  for (const reach of REACHES) {
    const entries = await searchFrom(source, Math.max(0, sizeOf(source) - reach));
    if (entries) return entries;
  }
  throw zipError("no directory found, it is damaged or not a ZIP");
}
