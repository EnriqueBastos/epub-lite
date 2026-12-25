import { FileSource } from "./file-source";
import { lookup } from "./utils/mime";
import { decodeText, parseBytes, request, typeOf } from "./utils/request";
import { Zip, type ZipEntry, type ZipSource } from "./zip";

export type ArchiveInput = ArrayBuffer | ArrayBufferView | Blob | string;

const ZIP_SIGNATURE = "PK\x03\x04";

/** A string is base64, with or without "data:...;base64,", unless it is the bytes themselves. */
function binaryOf(text: string): string {
  if (text.startsWith(ZIP_SIGNATURE)) return text;
  return atob(text.startsWith("data:") ? text.slice(text.indexOf(",") + 1) : text);
}

function bytesOf(text: string): Uint8Array<ArrayBuffer> {
  const binary = binaryOf(text);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// By shape and not with instanceof: the input may come from another window
const isBlob = (input: ArchiveInput): input is Blob => typeof (input as Blob)?.arrayBuffer === "function";
const isBuffer = (input: ArchiveInput): input is ArrayBuffer => (input as ArrayBuffer)?.byteLength >= 0;

function toSource(input: ArchiveInput): ZipSource {
  if (typeof input === "string") return bytesOf(input);
  if (ArrayBuffer.isView(input)) return new Uint8Array(input.buffer as ArrayBuffer, input.byteOffset, input.byteLength);
  if (isBlob(input)) return input;
  if (isBuffer(input)) return new Uint8Array(input);
  throw new Error("Cannot open the book: expected an ArrayBuffer, Uint8Array, Blob or base64 string");
}

/** Reads the files of a zipped epub. Nothing is unzipped until it is asked for. */
export class Archive extends FileSource {
  zip?: Zip;
  private destroyed = false;

  /** `isBase64` is accepted for compatibility: strings are recognised without it. */
  async open(input: ArchiveInput, _isBase64?: boolean | string): Promise<Zip> {
    const zip = await Zip.open(toSource(await input));
    if (!this.destroyed) this.zip = zip;
    return zip;
  }

  async openUrl(zipUrl: string, isBase64?: boolean): Promise<Zip> {
    return this.open(await request(zipUrl, isBase64 ? "text" : "binary"));
  }

  has(url: string): boolean {
    return !!this.zip?.find(url);
  }

  /** `type` is "blob", "binary", "text" or a file extension; without it, the extension of the url. */
  async request(url: string, type?: string | null): Promise<any> {
    const kind = type || typeOf(url);
    if (kind === "blob") return this.getBlob(url);
    const bytes = await this.read(url);
    return kind === "binary" ? bytes.slice().buffer : parseBytes(bytes, kind);
  }

  async getBlob(url: string, mimeType?: string): Promise<Blob> {
    const entry = this.find(url);
    return this.zip!.blob(entry, mimeType || lookup(entry.name));
  }

  async getText(url: string): Promise<string> {
    return decodeText(await this.read(url));
  }

  override destroy(): void {
    this.destroyed = true;
    super.destroy();
    this.zip = undefined;
  }

  private async read(url: string): Promise<Uint8Array> {
    const entry = this.find(url);
    return this.zip!.bytes(entry);
  }

  private find(url: string): ZipEntry {
    if (!this.zip) throw new Error("The archive is not open");
    const entry = this.zip.find(url);
    if (!entry) throw new Error(`File not found in the epub: ${url}`);
    return entry;
  }
}

export default Archive;
