import { createRequire } from "node:module";
import { expect, pack, test } from "./page";

declare const E: any, outcome: any;

const nodePath = createRequire(import.meta.url)("path-webpack");

const xhtml = (body: string, head = "<title>t</title>", declaration = "") =>
  `${declaration}<html xmlns="http://www.w3.org/1999/xhtml"><head>${head}</head><body>${body}</body></html>`;

/** Text of the body of each file, asked for as Section does. */
const bodies = (data: string) =>
  (async () => {
    const archive = new E.Archive();
    await archive.open(data);
    const out: Record<string, unknown> = {};
    for (const name of archive.zip.entries.keys()) {
      const doc = await archive.request("/" + name);
      out[name] = [new XMLSerializer().serializeToString(doc).includes("<parsererror"), doc.querySelector("body")?.textContent.trim()];
    }
    return out;
  })();

test("encodings: byte order marks and declarations", async ({ page }) => {
  const text = "Año — ñandú";
  const utf16 = (declaration: string, mark = "") => Buffer.from(mark + xhtml(`<p>${text}</p>`, undefined, declaration), "utf16le");
  const files = {
    "utf8-bom.xhtml": Buffer.from("\ufeff" + xhtml(`<p>${text}</p>`, undefined, '<?xml version="1.0" encoding="utf-8"?>')),
    "utf16le.xhtml": utf16('<?xml version="1.0" encoding="UTF-16"?>', "\ufeff"),
    "utf16be.xhtml": Buffer.from(utf16('<?xml version="1.0" encoding="UTF-16"?>', "\ufeff")).swap16(),
    "utf16-no-mark.xhtml": utf16('<?xml version="1.0" encoding="UTF-16LE"?>'),
    "latin1.xhtml": Buffer.from(xhtml("<p>Año - ñandú</p>", undefined, '<?xml version="1.0" encoding="ISO-8859-1"?>'), "latin1"),
    "latin1.html": Buffer.from('<html><head><meta http-equiv="Content-Type" content="text/html; charset=windows-1252"></head><body>Año \x97 ñandú</body></html>', "latin1"),
    "lies-latin1.xhtml": Buffer.from(xhtml(`<p>${text}</p>`, '<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"/>')),
    "lies-utf16.xhtml": Buffer.from(xhtml(`<p>${text}</p>`, undefined, '<?xml version="1.0" encoding="UTF-16"?>')),
    "unknown.xhtml": Buffer.from(xhtml(`<p>${text}</p>`, undefined, '<?xml version="1.0" encoding="x-nonsense"?>')),
  };
  const result = await page.evaluate(bodies, pack(files));
  for (const name of Object.keys(files)) expect(result[name], name).toEqual([false, name === "latin1.xhtml" ? "Año - ñandú" : text]);
});

test("markup that is not well-formed is still shown whole", async ({ page }) => {
  const files = {
    "entities.xhtml": xhtml("<p>a&nbsp;b &mdash; c &amp; d &copy; &nonsense;</p><p>end</p>"),
    "ampersand.xhtml": xhtml("<p>R&D & co &lt;</p><p>end</p>"),
    "control.xhtml": xhtml("<p>a\x02b</p><p>end</p>"),
    "space-first.xhtml": "\n\n" + xhtml("<p>a</p><p>end</p>", undefined, '<?xml version="1.0"?>'),
    "unclosed.xhtml": xhtml("<p>a<br><i>b</p><p>end</p>", '<title/><script src="x.js"/><meta charset="utf-8">'),
    "attribute.xhtml": xhtml('<p class=x>a<a id="n1"/>b</p><p>end</p>'),
    "self-closed.html": xhtml("<p>a</p><p>end</p>", '<title/><script src="x.js"/>'),
  };
  const result: any = await page.evaluate(bodies, pack(files));
  expect(result).toEqual({
    "entities.xhtml": [false, "a\u00a0b — c & d © &nonsense;end"],
    "ampersand.xhtml": [false, "R&D & co <end"],
    "control.xhtml": [false, "abend"],
    "space-first.xhtml": [false, "aend"],
    "unclosed.xhtml": [false, "abend"],
    "attribute.xhtml": [false, "abend"],
    "self-closed.html": [false, "aend"],
  });
});

test("a repaired chapter keeps the structure its CFIs point to", async ({ page }) => {
  const result = await page.evaluate(() => {
    const doc = E.parseText('<html xmlns="http://www.w3.org/1999/xhtml"><body><table><tr><td>a&nbsp;b<a id="x"/>c</td></tr></table></body></html>', "xhtml");
    const td = doc.querySelector("td");
    return [doc.contentType, td.parentNode.parentNode.localName, td.childNodes.length];
  });
  expect(result).toEqual(["application/xhtml+xml", "table", 3]);
});

test("types", async ({ page }) => {
  const data = pack({
    "a.json": '{"a":1}', "bad.json": "{", "a.opf": "<package/>", "A.XHTML": xhtml("<p>x</p>"), "a.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>", "a.txt": "text",
  });
  const result = await page.evaluate(async (data) => {
    const archive = new E.Archive();
    await archive.open(data);
    const kind = (value: any) => Object.prototype.toString.call(value).slice(8, -1);
    return {
      json: await archive.request("/a.json"),
      bad: await outcome(archive.request("/bad.json")),
      opf: (await archive.request("/a.opf")).documentElement.localName,
      upper: (await archive.request("/A.XHTML")).contentType,
      svg: (await archive.request("/a.svg")).documentElement.localName,
      text: await archive.request("/a.txt"),
      forced: await archive.request("/a.opf", "text"),
      blob: kind(await archive.request("/a.txt", "blob")),
      binary: kind(await archive.request("/a.txt", "binary")),
      base64: await archive.getBase64("/a.txt"),
    };
  }, data);
  expect(result).toMatchObject({
    json: { a: 1 }, opf: "package", upper: "application/xhtml+xml", svg: "svg", text: "text", forced: "<package/>",
    blob: "Blob", binary: "ArrayBuffer", base64: `data:text/plain;base64,${Buffer.from("text").toString("base64")}`,
  });
  expect(result.bad.error).toMatch(/JSON/);
});

test("request over HTTP", async ({ page }) => {
  await page.route("http://epub.test/files/**", (route) => {
    const name = route.request().url().split("/").pop()!;
    if (name === "missing.xhtml") return route.fulfill({ status: 404, body: "no" });
    if (name === "down.xhtml") return route.abort();
    if (name === "headers.json") return route.fulfill({ body: JSON.stringify(route.request().headers()) });
    return route.fulfill({ contentType: "text/html; charset=iso-8859-1", body: Buffer.from(xhtml("<p>ñ</p>"), "latin1") });
  });
  const result = await page.evaluate(async () => ({
    chapter: (await E.request("/files/a.xhtml")).querySelector("p").textContent,
    query: (await E.request("/files/a.xhtml?v=1.2")).contentType,
    binary: (await E.request("/files/a.xhtml", "binary")).byteLength > 0,
    blob: (await E.request("/files/a.xhtml", "blob")).type,
    headers: (await E.request("/files/headers.json", null, true, { "X-Token": "t" }))["x-token"],
    status: await E.request("/files/missing.xhtml").catch((error: any) => [error instanceof Error, error.status]),
    down: await outcome(E.request("/files/down.xhtml")),
  }));
  expect(result).toMatchObject({ chapter: "ñ", query: "application/xhtml+xml", binary: true, headers: "t", status: [true, 404], down: { error: expect.stringContaining("Network error") } });
});

test("paths are those of epub.js", async ({ page }) => {
  const paths = ["", "/", "a", "/a", "a/", "/a/", "a/b.c", "/a/b.c", "../a", "./a/./b", "/a/../../b", "a//b", ".hidden", "a/.hidden", "a.b.c", "a.", "..", ".", "/OEBPS/text/ch1.xhtml", "a b/ñ.x", "dir.x/file"];
  const pairs = paths.flatMap((a) => paths.map((b) => [a, b]));
  const cwd = process.cwd;
  process.cwd = () => "/";
  const expected = {
    resolve: pairs.map(([a, b]) => nodePath.resolve(a, b)),
    relative: pairs.map(([a, b]) => nodePath.relative(a, b)),
    parse: paths.map((path) => nodePath.parse(path)),
  };
  process.cwd = cwd;
  const result = await page.evaluate(
    ([paths, pairs]) => ({
      resolve: pairs.map(([a, b]) => E.resolvePath(a, b)),
      relative: pairs.map(([a, b]) => E.relativePath(a, b)),
      parse: paths.map((path) => new E.Path("").parse(path)),
    }),
    [paths, pairs] as const,
  );
  expect(result.parse).toEqual(expected.parse);
  expect(result.resolve).toEqual(expected.resolve);
  expect(result.relative).toEqual(expected.relative);
});

test("an address of thousands of slashes or question marks is read at once", async ({ page }) => {
  const time = await page.evaluate(() => {
    const LENGTH = 200_000;
    const start = performance.now();
    new E.Path(`a${"/".repeat(LENGTH)}b`);
    E.lookup(`${"?".repeat(LENGTH)}\n`);
    return performance.now() - start;
  });
  expect(time).toBeLessThan(500);
});

test("an address may hold another one in its query", async ({ page }) => {
  const result = await page.evaluate(() => {
    const proxied = new E.Url("https://proxy.test/get?url=https://a.b/c.epub");
    const local = new E.Url("/proxy?url=https://a.b/c.epub");
    return [proxied.origin, proxied.href, local.href, new E.Path("/ch1.xhtml?from=https://a.b/").path, new E.Url("/b/", "").relative("/b/x?y=http://a")];
  });
  expect(result).toEqual(["https://proxy.test", "https://proxy.test/get?url=https://a.b/c.epub", "http://epub.test/proxy?url=https://a.b/c.epub", "/ch1.xhtml?from=https://a.b/", nodePath.relative("/b/x?y=http://a", "/b/")]);
});

test("numbers are those of epub.js", async ({ page }) => {
  const result = await page.evaluate(() => {
    const values = [0, -1.5, "3", "0.5", "1.0", "1e-1", "", " ", "12px", null, undefined, true, NaN, Infinity, []];
    return [values.map(E.isNumber), values.map(E.isFloat)];
  });
  const yes = (...indexes: number[]) => Array.from({ length: 15 }, (_, i) => indexes.includes(i));
  expect(result).toEqual([yes(0, 1, 2, 3, 4, 5), yes(1, 3, 4, 5)]);
});

test("Url", async ({ page }) => {
  const result = await page.evaluate(() => {
    const show = (url: any) => [url.href, url.origin, url.directory, url.filename, url.extension, url.hash, url.resolve("../x.css"), url.toString()];
    return [show(new E.Url("/", "")), show(new E.Url("https://a.b/c/d.epub?x=1#h")), show(new E.Url("books/e.opf")), show(new E.Url("ch2.xhtml#p", "/OEBPS/ch1.xhtml"))];
  });
  expect(result).toEqual([
    ["/", "", "/", "", "", "", "/x.css", "/"],
    ["https://a.b/c/d.epub?x=1#h", "https://a.b", "/c/", "d.epub?x=1", "epub?x=1", "#h", "https://a.b/x.css", "https://a.b/c/d.epub?x=1#h"],
    ["http://epub.test/books/e.opf", "http://epub.test", "/books/", "e.opf", "opf", "", "http://epub.test/x.css", "http://epub.test/books/e.opf"],
    ["ch2.xhtml#p", "", "/OEBPS/", "ch2.xhtml#p", "xhtml#p", "", "/x.css", "ch2.xhtml#p"],
  ]);
});
