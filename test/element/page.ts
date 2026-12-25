import { fileURLToPath } from "node:url";
import { test as base, expect, type Page } from "@playwright/test";
import { buildSync } from "esbuild";
import { fixture } from "../fixtures.mjs";

export { expect };

const ORIGIN = "http://epub.test";

export const elementCode = buildSync({
  entryPoints: [fileURLToPath(new URL("../../src/element.ts", import.meta.url))],
  bundle: true,
  format: "iife",
  globalName: "E",
  target: "es2022",
  write: false,
}).outputFiles[0].text;

/** Functions available in the page, as globals. */
function helpers() {
  const w = window as any;
  const created = new Set<string>();
  const { createObjectURL, revokeObjectURL } = URL;
  URL.createObjectURL = (blob) => {
    const url = createObjectURL.call(URL, blob);
    created.add(url);
    return url;
  };
  URL.revokeObjectURL = (url) => {
    created.delete(url);
    revokeObjectURL.call(URL, url);
  };

  w.viewer = () => document.querySelector("epub-viewer");
  w.sleep = (time: number) => new Promise((done) => setTimeout(done, time));
  w.told = (type: string, target = document) => new Promise((done) => target.addEventListener(type, (event: any) => done(event.detail), { once: true }));
  w.leftovers = () => ({ frames: w.frames(), blobs: created.size });
  w.frames = () => [...document.querySelectorAll("epub-viewer")].reduce((sum, { shadowRoot }) => sum + shadowRoot!.querySelectorAll("iframe").length, 0);
  w.placeOf = ({ start }: any) => [start.index, start.displayed.page];
  w.place = () => w.placeOf(w.viewer().rendition.location);

  /** Puts an element in the page with those properties, and waits for its first page. */
  w.show = async (properties: object) => {
    const viewer = Object.assign(document.createElement("epub-viewer"), { style: "height: 600px" }, properties);
    const relocated = w.told("relocated");
    document.body.append(viewer);
    await relocated;
    return viewer;
  };
}

const bookOf = (url: string) => fixture(/(\w+)\.epub$/.exec(url)![1]).bytes;

async function serve(page: Page) {
  await page.route(`${ORIGIN}/**`, (route) => route.fulfill({ contentType: "text/html", body: "<!DOCTYPE html><style>body{margin:0}</style>" }));
  await page.route(`${ORIGIN}/*.epub`, (route) => route.fulfill({ body: bookOf(route.request().url()) }));
  await page.route(`${ORIGIN}/none.epub`, (route) => route.fulfill({ status: 404 }));
}

/** An empty page without the element. Fails if the page throws. */
export const bare = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width: 390, height: 844 });
    await serve(page);
    await page.goto(ORIGIN);
    await page.evaluate(helpers);
    await use(page);
    expect(errors).toEqual([]);
  },
});

/** An empty page where `<epub-viewer>` is defined. */
export const test = bare.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    await page.addScriptTag({ content: elementCode });
    await use(page);
  },
});
