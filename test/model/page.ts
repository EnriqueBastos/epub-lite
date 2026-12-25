import { test as base, expect, type Page } from "@playwright/test";
import { buildSync } from "esbuild";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { zip } from "../helpers/zip.mjs";

export { expect };

const root = new URL("../../", import.meta.url);
const MODULES = ["book", "container", "displayoptions", "epubcfi", "locations", "navigation", "packaging", "pagelist", "section", "spine", "utils/dom"];

const bundle = buildSync({
  stdin: {
    contents: MODULES.map((name) => `export * from "./${name}";`).join("\n"),
    resolveDir: fileURLToPath(new URL("src", root)),
  },
  bundle: true,
  format: "iife",
  globalName: "E",
  target: "es2020",
  write: false,
}).outputFiles[0].text;

const original = ["node_modules/jszip/dist/jszip.min.js", "node_modules/epubjs/dist/epub.min.js"]
  .map((path) => readFileSync(new URL(path, root), "utf8"));

export const xhtml = (body: string, head = "<title>Title</title>") =>
  `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head>${head}</head><body>${body}</body></html>`;

export const opf = (parts: { metadata?: string; manifest?: string; spine?: string; attributes?: string; spineAttributes?: string }) =>
  `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" ${parts.attributes ?? ""}><metadata xmlns:dc="http://purl.org/dc/elements/1.1/">${parts.metadata ?? ""}</metadata><manifest>${parts.manifest ?? ""}</manifest><spine ${parts.spineAttributes ?? ""}>${parts.spine ?? ""}</spine></package>`;

export const CONTAINER = `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OPS/package.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`;

export type Files = Record<string, string>;

/** Files of a book with those chapters; `extra` adds or replaces. */
export function bookFiles(chapters: Files, extra: Files = {}): Files {
  const names = Object.keys(chapters);
  return {
    "META-INF/container.xml": CONTAINER,
    "OPS/package.opf": opf({
      metadata: "<dc:title>Small book</dc:title><dc:identifier>small</dc:identifier>",
      manifest: names.map((name, i) => `<item id="c${i}" href="${name}" media-type="application/xhtml+xml"/>`).join(""),
      spine: names.map((_, i) => `<itemref idref="c${i}"/>`).join(""),
    }),
    ...Object.fromEntries(names.map((name) => [`OPS/${name}`, chapters[name]])),
    ...extra,
  };
}

/** Zipped as base64, which goes into the page as it is. */
export const pack = (files: Files): string =>
  zip(Object.entries(files).map(([name, data]) => ({ name, data }))).toString("base64");

/** A blank page of a real origin with the model in `E` and epub.js in `ePub`. Unhandled rejections fail the test. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.route("http://epub.test/**", (route) =>
      new URL(route.request().url()).pathname === "/"
        ? route.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><body></body>" })
        : route.fulfill({ status: 404, body: "" }));
    for (const content of [...original, `${bundle}; globalThis.E = E;`]) await page.addInitScript({ content });
    await page.addInitScript(() => {
      const g = globalThis as any;
      g.bytes = (base64: string) => Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)).buffer;
      g.xml = (text: string, type = "application/xhtml+xml") => new DOMParser().parseFromString(text, type);
      /** Random numbers that are the same every time. */
      g.random = (seed = 1) => (limit: number) => (seed = (seed * 48271) % 2147483647) % limit;
      /** How a promise ends: "resolved", "rejected" or "pending". */
      g.state = (promise: Promise<unknown>, wait = 300) =>
        Promise.race([
          promise.then(() => "resolved", () => "rejected"),
          new Promise((resolve) => setTimeout(resolve, wait, "pending")),
        ]);
    });
    await page.goto("http://epub.test/");
    await use(page);
    expect(errors).toEqual([]);
  },
});
