import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { basename, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fixture, fixtureNames } from "../fixtures.mjs";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DRIVER = fileURLToPath(new URL("driver/", import.meta.url));
const ORIGINAL = ["node_modules/jszip/dist/jszip.min.js", "node_modules/epubjs/dist/epub.min.js"];
const HEADERS = { "cache-control": "no-store", "access-control-allow-origin": "*" };
const MEDIA_TYPES = { ".html": "text/html", ".xhtml": "application/xhtml+xml", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".ncx": "application/x-dtbncx+xml", ".opf": "application/oebps-package+xml", ".xml": "application/xml", ".epub": "application/epub+zip" };

/** `OURS=original` puts the original on both sides, to validate the harness itself; `OURS=/a/build.js` tests that build. */
function scriptsOfOurs(choice = process.env.OURS) {
  if (choice === "original") return ORIGINAL;
  return [choice ?? "dist/epub.min.js"];
}

const SCRIPTS = { original: ORIGINAL, ours: scriptsOfOurs() };

const hostPage = (lib) => `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Reader</title>
<style>html, body { margin: 0; height: 100%; overflow: hidden; background: #fff; } #viewer { width: 100vw; height: 100vh; }</style></head>
<body><div id="viewer"></div>
${SCRIPTS[lib].map((_, i) => `<script src="/lib/${lib}/${i}.js"></script>`).join("\n")}
<script type="module" src="/driver/index.js"></script>
</body></html>`;

const readIfExists = (path) => (existsSync(path) ? readFileSync(path) : undefined);

const isFixture = (name) => fixtureNames.includes(name);

const fileName = (name) => basename(name, extname(name));

function createRoutes(books) {
  return {
    host: ([lib]) => SCRIPTS[lib] && { body: hostPage(lib), type: ".html" },
    driver: ([name]) => ({ body: readIfExists(DRIVER + basename(name)), type: ".js" }),
    lib: ([lib, file]) => ({ body: readIfExists(resolve(ROOT, SCRIPTS[lib][parseInt(file, 10)])), type: ".js" }),
    books: ([file]) => ({ body: books.get(fileName(file)) ?? (isFixture(fileName(file)) ? fixture(fileName(file)).bytes : undefined), type: ".epub" }),
    unzipped: ([name, ...path]) => ({ body: isFixture(name) ? fixture(name).files[path.join("/")] : undefined, type: extname(path.join("/")) }),
  };
}

function answer(routes, request, response) {
  const [route, ...rest] = decodeURIComponent(new URL(request.url, "http://localhost").pathname).split("/").slice(1);
  const { body, type } = routes[route]?.(rest) ?? {};
  if (!body) return response.writeHead(404, HEADERS).end();
  response.writeHead(200, { ...HEADERS, "content-type": MEDIA_TYPES[type] ?? "application/octet-stream" }).end(body);
}

const listen = (server) => new Promise((done) => server.listen(0, "127.0.0.1", done));

function close(server) {
  server.closeAllConnections();
  return new Promise((done) => server.close(done));
}

/**
 * Serves the host page of each library (`/host/original`, `/host/ours`), fixtures and added books as `/books/<name>.epub`,
 * and the files of a fixture under `/unzipped/<name>/`, for books that are opened as a directory.
 */
export async function startServer() {
  const books = new Map();
  const routes = createRoutes(books);
  const server = createServer((request, response) => answer(routes, request, response));
  await listen(server);
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    host: (lib) => `${url}/host/${lib}`,
    book: (name) => `${url}/books/${encodeURIComponent(name)}.epub`,
    /** Serves a file from disk, and returns the name to ask for it by. */
    add(path) {
      const name = fileName(path);
      books.set(name, readFileSync(path));
      return name;
    },
    close: () => close(server),
  };
}
