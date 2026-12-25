import { inflateNative, inflateSync } from "./inflate";
import { withoutQuery } from "./utils/path";
import { decodeUri } from "./utils/url";
import { readDirectory, type ZipEntry } from "./zip/directory";
import { LOCAL_HEADER, read, readRecord, sizeOf, zipError, type ZipSource } from "./zip/source";

export type { ZipEntry } from "./zip/directory";
export type { ZipSource } from "./zip/source";

const STORED = 0;
const DEFLATED = 8;
/** DEFLATE cannot do better than this, so a bigger claim is a lie made to exhaust the memory. */
const MAX_RATIO = 1032;
const MAX_SIZE = 2 ** 29;
/** Below this the start-up cost of the native decompressor is more than the work itself. */
const MIN_NATIVE_SIZE = 4096;

/** Spelling that is the same for names that differ in case or in how accents are composed. */
const fold = (name: string): string => name.normalize().toLowerCase();

/** The names that a path may stand for: with a leading slash, a query or a fragment, percent-encoded. */
function namesFor(path: string): string[] {
  const plain = path.replace(/^\/+/, "");
  const bare = withoutQuery(plain);
  return [plain, bare, decodeUri(plain), decodeUri(bare)];
}

function firstOf(entries: Map<string, ZipEntry>, names: string[]): ZipEntry | undefined {
  const name = names.find((candidate) => entries.has(candidate));
  return name === undefined ? undefined : entries.get(name);
}

async function inflate(data: Uint8Array<ArrayBuffer>, { name, size, compressedSize, method }: ZipEntry): Promise<Uint8Array<ArrayBuffer>> {
  if (method !== DEFLATED) throw new Error(`"${name}" uses an unknown compression method (${method})`);
  if (size > compressedSize * MAX_RATIO || size > MAX_SIZE) throw zipError(`"${name}" claims an impossible size`);
  // It may not be supported; damaged data fails again below, with the same error in every browser
  const inflated = size >= MIN_NATIVE_SIZE && (await inflateNative(data, size).catch(() => undefined));
  if (inflated) return inflated;
  try {
    return inflateSync(data, size);
  } catch (cause) {
    throw zipError(`"${name}" is damaged (${(cause as Error).message})`);
  }
}

/** Reads the directory of a ZIP file, and its entries one by one when they are asked for. */
export class Zip {
  readonly entries = new Map<string, ZipEntry>();
  private folded?: Map<string, ZipEntry>;

  private constructor(private source: ZipSource, entries: ZipEntry[]) {
    for (const entry of entries) if (!entry.name.endsWith("/")) this.entries.set(entry.name, entry);
  }

  static async open(source: ZipSource): Promise<Zip> {
    return new Zip(source, await readDirectory(source));
  }

  /** Accepts percent-encoded paths, a leading slash, a query or a fragment, and the wrong case. */
  find(path: string): ZipEntry | undefined {
    const names = namesFor(path);
    return firstOf(this.entries, names) ?? firstOf(this.foldedEntries(), names.map(fold));
  }

  async bytes(entry: ZipEntry): Promise<Uint8Array<ArrayBuffer>> {
    const data = await read(this.source, ...(await this.locate(entry)));
    return entry.method === STORED ? data : inflate(data, entry);
  }

  async blob(entry: ZipEntry, type: string): Promise<Blob> {
    // A stored entry of a file on disk stays on disk
    if (!(this.source instanceof Uint8Array) && entry.method === STORED) return this.source.slice(...(await this.locate(entry)), type);
    return new Blob([await this.bytes(entry)], { type });
  }

  private foldedEntries(): Map<string, ZipEntry> {
    return (this.folded ??= new Map([...this.entries].map(([name, entry]) => [fold(name), entry])));
  }

  /** Position of the data of an entry. The local header has to be read: its extra field may differ from the directory's. */
  private async locate({ name, offset, compressedSize, encrypted }: ZipEntry): Promise<[start: number, end: number]> {
    if (encrypted) throw new Error(`"${name}" is encrypted`);
    const header = await readRecord(this.source, offset, LOCAL_HEADER);
    if (!header) throw zipError(`"${name}" is not where it should be`);
    const start = offset + LOCAL_HEADER.size + header.getUint16(26, true) + header.getUint16(28, true);
    const end = start + compressedSize;
    if (end > sizeOf(this.source)) throw zipError(`"${name}" is cut`);
    return [start, end];
  }
}
