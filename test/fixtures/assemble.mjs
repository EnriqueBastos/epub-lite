import { zip } from "../helpers/zip.mjs";
import { escape, page } from "./markup.mjs";

const MEDIA_TYPES = { xhtml: "application/xhtml+xml", html: "application/xhtml+xml", css: "text/css", png: "image/png", svg: "image/svg+xml", ttf: "font/ttf", ncx: "application/x-dtbncx+xml" };
const AUTHOR = "Epub Lite Fixtures";

const attribute = (name, value) => (value ? ` ${name}="${value}"` : "");

const manifestItem = ({ href, id, properties }) => `<item id="${id}" href="${href}" media-type="${MEDIA_TYPES[href.split(".").pop()]}"${attribute("properties", properties)}/>`;

function assetItems({ files, cover, version }) {
  return Object.keys(files).map((path, i) => {
    const isCover = path === cover;
    return { href: files[path].href ?? path, id: isCover ? "cover-image" : `asset${i}`, properties: isCover && version === 3 ? "cover-image" : "" };
  });
}

const chapterItems = ({ chapters }) => chapters.map(({ href, itemProperties }, i) => ({ href, id: `ch${i}`, properties: itemProperties }));

const tocItem = ({ version }) => (version === 3 ? { href: "nav.xhtml", id: "nav", properties: "nav" } : { href: "toc.ncx", id: "ncx" });

const manifest = (book) => [book.extraManifest, ...[...assetItems(book), ...chapterItems(book), tocItem(book)].map(manifestItem)].filter(Boolean).join("\n");

const spine = ({ chapters }) => chapters.map(({ linear, properties }, i) => `<itemref idref="ch${i}"${attribute("linear", linear)}${attribute("properties", properties)}/>`).join("\n");

const packageDocument = (book) => `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="${book.version}.0" unique-identifier="uid" xml:lang="${book.language}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">
<dc:identifier id="uid">urn:fixture:${book.id}</dc:identifier>
<dc:title>${escape(book.title)}</dc:title>
<dc:creator>${AUTHOR}</dc:creator>
<dc:publisher>Fixture Press</dc:publisher>
<dc:description>A generated book.</dc:description>
<dc:date>2024-01-01</dc:date>
<dc:rights>Public domain</dc:rights>
<dc:language>${book.language}</dc:language>
${book.version === 3 ? '<meta property="dcterms:modified">2024-01-01T00:00:00Z</meta>' : ""}
${book.cover ? '<meta name="cover" content="cover-image"/>' : ""}
${book.metadata}
</metadata>
<manifest>
${manifest(book)}
</manifest>
<spine${attribute("toc", book.version === 2 && "ncx")}${attribute("page-progression-direction", book.direction)}>
${spine(book)}
</spine>
</package>`;

const navList = (items) => `<ol>${items.map(({ href, label, children = [] }) => `<li><a href="${href}">${escape(label)}</a>${children.length ? navList(children) : ""}</li>`).join("\n")}</ol>`;

const landmarksNav = (landmarks) => (landmarks ? `<nav epub:type="landmarks"><ol>${landmarks.map(({ type, href, label }) => `<li><a epub:type="${type}" href="${href}">${label}</a></li>`).join("")}</ol></nav>` : "");

const pageListNav = (pages) => (pages ? `<nav epub:type="page-list"><ol>${pages.map(({ href, label }) => `<li><a href="${href}">${label}</a></li>`).join("")}</ol></nav>` : "");

const navDocument = ({ toc, landmarks, pages }) => page("Contents", `<nav epub:type="toc" id="toc"><h1>Contents</h1>${navList(toc)}</nav>
${landmarksNav(landmarks)}
${pageListNav(pages)}`, { css: [] });

const ncxPoints = (items, counter) => items.map(({ href, label, children = [] }) => {
  const order = ++counter.last;
  return `<navPoint id="np${order}" playOrder="${order}"><navLabel><text>${escape(label)}</text></navLabel><content src="${href}"/>${ncxPoints(children, counter)}</navPoint>`;
}).join("\n");

const ncxDocument = ({ id, title, toc }) => `<?xml version="1.0" encoding="UTF-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="urn:fixture:${id}"/></head>
<docTitle><text>${escape(title)}</text></docTitle><navMap>
${ncxPoints(toc, { last: 0 })}
</navMap></ncx>`;

const containerDocument = (folder) => `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="${folder}content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;

const assetEntries = ({ files, folder }) => Object.entries(files).map(([path, file]) => ({ name: folder + path, data: file.data ?? file, store: path.endsWith(".png") }));

const chapterEntries = ({ chapters, folder }) => chapters.filter(({ body }) => body).map(({ file, href, body }) => ({ name: folder + (file ?? href), data: body }));

const tocEntry = (book) => (book.version === 3 ? { name: `${book.folder}nav.xhtml`, data: navDocument(book) } : { name: `${book.folder}toc.ncx`, data: ncxDocument(book) });

const zipEntries = (book) => [
  { name: "mimetype", data: "application/epub+zip", store: true },
  { name: "META-INF/container.xml", data: containerDocument(book.folder) },
  { name: `${book.folder}content.opf`, data: packageDocument(book) },
  tocEntry(book),
  ...assetEntries(book),
  ...chapterEntries(book),
];

const DEFAULTS = { language: "en", version: 3, folder: "OEBPS/", files: {}, metadata: "", extraManifest: "" };

/**
 * Puts the files of a book together. A chapter has `href` as the manifest writes it, `file` when its name in the ZIP is
 * another one, and no `body` when its file is missing.
 */
export function assemble(definition) {
  const book = { ...DEFAULTS, ...definition };
  const entries = zipEntries(book);
  return {
    name: book.id,
    title: book.title,
    bytes: zip(entries, book.zipOptions),
    files: Object.fromEntries(entries.map(({ name, data }) => [name, Buffer.from(data)])),
    chapters: book.chapters.map(({ href, linear }) => ({ href, linear: linear !== "no" })),
  };
}
