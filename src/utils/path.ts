export interface ParsedPath {
  root: string;
  dir: string;
  base: string;
  ext: string;
  name: string;
}

/** Has a protocol and a host. A relative url may hold a whole one in its query: "/proxy?url=https://...". */
export const isAbsoluteUrl = (text: string): boolean => /^[a-z][\w+.-]*:\/\//i.test(text);

export const withoutQuery = (url: string): string => url.replace(/[?#][^]*/, "");

function withoutLastSlashes(path: string): string {
  let { length } = path;
  while (length > 1 && path[length - 1] === "/") length--;
  return path.slice(0, length);
}

const segmentsOf = (path: string): string[] => resolvePath(path).split("/").filter(Boolean);

/** Joins the parts the way Node's path.resolve does with "/" as current directory: the result is always absolute. */
export function resolvePath(...parts: string[]): string {
  let start = parts.length - 1;
  while (start > 0 && !parts[start].startsWith("/")) start--;
  const out: string[] = [];
  for (const part of parts.slice(start).join("/").split("/")) {
    if (part === "..") out.pop();
    else if (part && part !== ".") out.push(part);
  }
  return "/" + out.join("/");
}

/** Way from the directory `from` to `to`. */
export function relativePath(from: string, to: string): string {
  const source = segmentsOf(from);
  const target = segmentsOf(to);
  let shared = 0;
  while (shared < source.length && source[shared] === target[shared]) shared++;
  return [...source.slice(shared).fill(".."), ...target.slice(shared)].join("/");
}

/** Parses and resolves path strings, like Node's posix `path`. */
export class Path {
  path: string;
  directory: string;
  filename: string;
  extension: string;

  constructor(pathString: string) {
    this.path = isAbsoluteUrl(pathString) ? new URL(pathString).pathname : pathString;
    const { dir, base, ext } = this.parse(this.path);
    this.directory = this.isDirectory(this.path) ? this.path : dir + "/";
    this.filename = base;
    this.extension = ext.slice(1);
  }

  parse(what: string): ParsedPath {
    const trimmed = withoutLastSlashes(what);
    const slash = trimmed.lastIndexOf("/");
    const root = what.startsWith("/") ? "/" : "";
    const base = trimmed.slice(slash + 1);
    const dot = base.lastIndexOf(".");
    const ext = dot > 0 && base !== ".." ? base.slice(dot) : "";
    return {
      root,
      dir: slash > 0 ? trimmed.slice(0, slash) : root,
      base,
      ext,
      name: ext ? base.slice(0, dot) : base,
    };
  }

  isAbsolute(what?: string): boolean {
    return (what || this.path).startsWith("/");
  }

  isDirectory(what: string): boolean {
    return what.endsWith("/");
  }

  /** `what` seen from the directory of this path, as an absolute path. */
  resolve(what: string): string {
    return resolvePath(this.directory, what);
  }

  /** Way from the directory of this path to `what`. */
  relative(what: string): string {
    return isAbsoluteUrl(what) ? what : relativePath(this.directory, what);
  }

  splitPath(filename: string): string[] {
    const { root, dir, base, ext } = this.parse(filename);
    const directory = dir.slice(root.length);
    return [root, directory && directory + "/", base, ext];
  }

  toString(): string {
    return this.path;
  }
}

export default Path;
