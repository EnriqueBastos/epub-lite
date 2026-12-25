export type ZipSource = Uint8Array<ArrayBuffer> | Blob;

interface RecordType {
  signature: number;
  /** Without the parts of variable length at its end. */
  size: number;
}

export const LOCAL_HEADER: RecordType = { signature: 0x04034b50, size: 30 };
export const DIRECTORY_ENTRY: RecordType = { signature: 0x02014b50, size: 46 };
export const END: RecordType = { signature: 0x06054b50, size: 22 };
export const END_64: RecordType = { signature: 0x06064b50, size: 56 };
export const END_64_LOCATOR: RecordType = { signature: 0x07064b50, size: 20 };

export const zipError = (message: string): Error => new Error(`Invalid ZIP file: ${message}`);

export const sizeOf = (source: ZipSource): number => (source instanceof Uint8Array ? source.length : source.size);

export async function read(source: ZipSource, start: number, end: number): Promise<Uint8Array<ArrayBuffer>> {
  return source instanceof Uint8Array
    ? source.subarray(start, end)
    : new Uint8Array(await source.slice(start, end).arrayBuffer());
}

export async function readView(source: ZipSource, start: number, end: number): Promise<DataView> {
  const bytes = await read(source, start, end);
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

export const partOf = (view: DataView, start: number, end = view.byteLength): DataView =>
  new DataView(view.buffer, view.byteOffset + start, end - start);

/** Whether there is a whole record of that type at a position of the view. */
export const isRecord = (view: DataView, at: number, { signature, size }: RecordType): boolean =>
  at + size <= view.byteLength && view.getUint32(at, true) === signature;

/** undefined if there is no record of that type at that position of the file. */
export async function readRecord(source: ZipSource, position: number, type: RecordType): Promise<DataView | undefined> {
  if (position < 0) return undefined;
  const view = await readView(source, position, position + type.size);
  return isRecord(view, 0, type) ? view : undefined;
}
