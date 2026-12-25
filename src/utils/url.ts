import { isAbsoluteUrl, Path, relativePath, resolvePath } from "./path";

/** Like decodeURIComponent, but a stray "%" gives the text back instead of throwing. */
export function decodeUri(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

function parseUrl(text: string, base?: string): URL | undefined {
  try {
    return new URL(text, base);
  } catch {
    return undefined;
  }
}

const pageAddress = (): string | undefined => (typeof location === "undefined" ? undefined : location.href);

/** Parses an absolute or relative url. Relative ones are resolved against `baseString`, by default the page's address. */
export class Url {
  Url?: URL;
  Path: Path;
  href: string;
  protocol = "";
  origin = "";
  hash = "";
  search = "";
  base?: string | false;
  directory: string;
  filename: string;
  extension: string;

  constructor(urlString: string, baseString?: string | false) {
    const isAbsolute = isAbsoluteUrl(urlString);
    this.href = urlString;
    this.base = isAbsolute ? baseString : (baseString ?? pageAddress());
    if (isAbsolute || this.base) this.Url = parseUrl(urlString, this.base || undefined);
    if (this.Url) {
      const { href, protocol, origin, hash, search } = this.Url;
      Object.assign(this, { href, protocol, origin, hash, search });
    }
    this.Path = new Path(this.pathnameOf(urlString));
    this.directory = this.Path.directory;
    this.filename = this.Path.filename;
    this.extension = this.Path.extension;
  }

  path(): Path {
    return this.Path;
  }

  /** Absolute url of `what`, seen from the directory of this url. */
  resolve(what: string): string {
    return isAbsoluteUrl(what) ? what : this.origin + resolvePath(this.directory, what);
  }

  /** Way from `what` to the directory of this url (sic, as in epub.js). */
  relative(what: string): string {
    return relativePath(what, this.directory);
  }

  toString(): string {
    return this.href;
  }

  private pathnameOf(urlString: string): string {
    if (this.Url) return this.Url.pathname + this.Url.search;
    // The base is only a path
    return this.base ? new Path(this.base).resolve(urlString) : urlString;
  }
}

export default Url;
