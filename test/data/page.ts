import { test as base, expect, type Page } from "@playwright/test";
import { buildSync } from "esbuild";
import { fileURLToPath } from "node:url";
import { zip } from "../helpers/zip.mjs";

export { expect, zip };

const MODULES = ["archive", "resources", "store", "zip", "inflate", "utils/url", "utils/path", "utils/mime", "utils/request", "utils/core"];

const bundle = buildSync({
  stdin: {
    contents: MODULES.map((name) => `export * from "./${name}";`).join("\n"),
    resolveDir: fileURLToPath(new URL("../../src", import.meta.url)),
  },
  bundle: true,
  format: "iife",
  globalName: "E",
  target: "es2020",
  write: false,
}).outputFiles[0].text;

const TYPES: Record<string, string> = { css: "text/css", svg: "image/svg+xml", png: "image/png", xhtml: "application/xhtml+xml", js: "text/javascript" };

/** 1x1 red dot. */
export const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==", "base64");

export type Files = Record<string, string | Buffer>;

/** Zips as base64, the simplest way into the page; Archive.open takes it as it is. */
export const pack = (files: Files, options?: { descriptors?: boolean; comment?: string }): string =>
  zip(Object.entries(files).map(([name, data]) => ({ name, data, store: name.endsWith(".png") })), options).toString("base64");

/** Manifest as Packaging gives it, for the files under OEBPS/. */
export const manifest = (files: Files) =>
  Object.fromEntries(
    Object.keys(files)
      .filter((name) => name.startsWith("OEBPS/"))
      .map((name, index) => {
        const href = name.slice(6).split("/").map(encodeURIComponent).join("/");
        return [`item${index}`, { href, type: TYPES[name.split(".").pop()!] ?? "application/octet-stream" }];
      }),
  );

/** A blank page of a real origin with the data layer in the global `E`. Blob URLs are counted in `live`. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await page.route("http://epub.test/", (route) => route.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><body></body>" }));
    await page.addInitScript(() => {
      const live = ((globalThis as any).live = new Set<string>());
      const { createObjectURL, revokeObjectURL } = URL;
      URL.createObjectURL = (blob: Blob) => {
        const url = createObjectURL.call(URL, blob);
        live.add(url);
        return url;
      };
      URL.revokeObjectURL = (url: string) => {
        live.delete(url);
        revokeObjectURL.call(URL, url);
      };
    });
    await page.addInitScript({ content: `${bundle}; globalThis.E = E;` });
    await page.addInitScript(() => {
      const g = globalThis as any;
      /** Archive and Resources as Book creates them. */
      g.open = async (zip: string, manifest: any, replacements = "blobUrl") => {
        const archive = new g.E.Archive();
        await archive.open(zip);
        const resolver = (path: string) => g.E.resolvePath("/OEBPS", path);
        return { archive, resources: new g.E.Resources(manifest, { archive, resolver, replacements }) };
      };
      g.outcome = (promise: Promise<unknown>) =>
        Promise.race([
          promise.then((value) => ({ value }), (error) => ({ error: error instanceof Error ? error.message : `not an Error: ${error}` })),
          new Promise((resolve) => setTimeout(resolve, 5000, { error: "never settled" })),
        ]);
    });
    await page.goto("http://epub.test/");
    await use(page);
  },
});
