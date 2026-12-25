import type { Archive } from "../archive";
import { lookup } from "../utils/mime";
import type { RequestMethod } from "../utils/request";
import { decodeUri } from "../utils/url";

export interface ManifestItem {
  href: string;
  type: string;
  [key: string]: any;
}

export interface FilesOptions {
  archive?: Archive;
  /** Path in the manifest to path in the book. */
  resolver?: (path: string) => string;
  request?: RequestMethod;
}

export interface BookFile {
  url: string;
  type: string;
}

interface Address {
  path: string;
  hash: string;
}

/** Only there to resolve paths: the files of an archive have no origin. */
const ORIGIN = "http://epub.invalid";
const NOT_A_FILE = /^\s*(#|data:|blob:|$)/i;

export const isPage = ({ type }: { type?: string }): boolean => /html/.test(type ?? "");

/** Without query and decoded: the same file is written in many ways. */
function addressOf(reference: string, base = ORIGIN): Address | undefined {
  try {
    const { origin, pathname, hash } = new URL(reference, new URL(base, ORIGIN));
    return { path: (origin === ORIGIN ? "" : origin) + decodeUri(pathname), hash };
  } catch {
    return undefined;
  }
}

/** The extension is right more often than the manifest, but it does not always tell that a file is a page. */
function typeOf(url: string, declared?: string): string {
  const type = lookup(url, declared);
  return isPage({ type: declared }) && !isPage({ type }) ? declared! : type;
}

/** Finds and reads the files of a book, zipped or not. */
export class BookFiles {
  private items: ManifestItem[] = [];
  private index?: Map<string, BookFile>;

  constructor(private options: FilesOptions) {}

  list(items: ManifestItem[]): void {
    this.items = items;
    this.index = undefined;
  }

  resolve(path: string): string {
    return this.options.resolver?.(path) ?? path;
  }

  fileOf({ href, type }: ManifestItem): BookFile {
    const url = this.resolve(href);
    return { url, type: typeOf(url, type) };
  }

  /** The file of the book that a file at `base` refers to. */
  locate(reference: string, base: string): (BookFile & { hash: string }) | undefined {
    const address = NOT_A_FILE.test(reference) ? undefined : addressOf(reference, base);
    const file = address && (this.listed().get(address.path) ?? this.unlisted(address.path));
    return file && { ...file, hash: address.hash };
  }

  text(url: string): Promise<string> {
    const { archive, request } = this.options;
    return archive ? archive.getText(url) : request!(url, "text");
  }

  async blob({ url, type }: BookFile): Promise<Blob> {
    const { archive, request } = this.options;
    return archive ? archive.getBlob(url, type) : new Blob([await request!(url, "blob")], { type });
  }

  private listed(): Map<string, BookFile> {
    this.index ??= new Map(
      this.items.map((item) => {
        const file = this.fileOf(item);
        return [addressOf(file.url)?.path ?? "", file];
      }),
    );
    return this.index;
  }

  /** Many books forget to list files that they do have. */
  private unlisted(path: string): BookFile | undefined {
    return this.options.archive?.has(path) ? { url: path, type: lookup(path) } : undefined;
  }
}
