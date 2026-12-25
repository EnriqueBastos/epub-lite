import { withoutQuery } from "./path";

// What a book can hold and a browser can show; the 200 types of epub.js cost more than they give
const TYPES =
  "application/xhtml+xml xhtml xht,text/html html htm,text/css css,image/svg+xml svg,image/jpeg jpg jpeg jpe,image/png png," +
  "image/gif gif,image/webp webp,image/avif avif,image/bmp bmp,image/tiff tif tiff,font/ttf ttf,font/otf otf,font/woff woff," +
  "font/woff2 woff2,application/javascript js mjs,application/json json,application/xml xml opf ncx,application/smil smil smi," +
  "application/pdf pdf,application/epub+zip epub,audio/mpeg mp3,audio/mp4 m4a,audio/ogg ogg oga opus,audio/wav wav," +
  "audio/aac aac,video/mp4 mp4 m4v,video/webm webm,video/ogg ogv,text/vtt vtt";

let types: Map<string, string> | undefined;

function readTypes(): Map<string, string> {
  const groups = TYPES.split(",").map((group) => group.split(" "));
  return new Map(groups.flatMap(([type, ...extensions]) => extensions.map((extension) => [extension, type] as const)));
}

/** MIME type for the extension of a file name or url. */
export function lookup(filename = "", fallback = "text/plain"): string {
  types ??= readTypes();
  const extension = withoutQuery(filename).split(".").pop()!;
  return types.get(extension.toLowerCase()) ?? fallback;
}
