import { test as base, expect, type Page } from "@playwright/test";
import { buildSync } from "esbuild";
import { fileURLToPath } from "node:url";

export { expect };

const code = buildSync({
  stdin: {
    contents: `
      export { Contents } from "./src/contents";
      export { Layout } from "./src/layout";
      export { Mapping } from "./src/mapping";
      export { Themes } from "./src/themes";
      export { Pane, Highlight, Underline, lineBoxes } from "./src/marks";
      export { Book } from "./src/book";
      export { default as OriginalMapping } from "epubjs/src/mapping";`,
    resolveDir: fileURLToPath(new URL("../..", import.meta.url)),
  },
  bundle: true,
  format: "iife",
  globalName: "E",
  target: "es2022",
  define: { global: "window" },
  logLevel: "error",
  write: false,
}).outputFiles[0].text;

/** Functions available in the page, as globals. */
const helpers = () => {
  const w = window as any;

  /** A chapter in an iframe, laid out; `pages` gives the pair of edges of each page. */
  w.chapter = async (html: string, { width = 400, height = 600, flow = "paginated", direction = "ltr", spread = "auto" } = {}) => {
    const frame = document.createElement("iframe");
    frame.style.cssText = `border:0;width:${width}px;height:${height}px`;
    frame.scrolling = "no";
    await new Promise((done) => {
      frame.onload = done;
      frame.srcdoc = html;
      document.body.replaceChildren(frame);
    });
    const doc = frame.contentDocument!;
    const contents = new w.E.Contents(doc, doc.body, "/6/4", 1);
    const layout = new w.E.Layout({ layout: "reflowable", spread, flow, direction });
    layout.calculate(width, height);
    const horizontal = (flow === "paginated") !== contents.writingMode().startsWith("vertical");
    const axis = horizontal ? "horizontal" : "vertical";
    layout.format(contents, undefined, axis);
    const step = horizontal ? layout.delta : layout.height;
    const total = Math.ceil((horizontal ? contents.textWidth() : contents.textHeight()) / step - 0.01) * step;
    frame.style[horizontal ? "width" : "height"] = `${total}px`;
    const pages: [number, number][] = [];
    for (let i = 0; (i + 0.5) * step < total; i++) {
      const start = horizontal && direction === "rtl" ? total - (i + 1) * step : i * step;
      pages.push([start, start + step]);
    }
    return { frame, doc, contents, layout, axis, direction, step, total, pages };
  };

  w.frames = (count = 2) => new Promise<void>((done) => {
    const step = () => (count-- ? requestAnimationFrame(step) : done());
    step();
  });

  /** All that sticks out of the page it starts at. */
  w.overflowing = ({ doc, layout, total }: any) => {
    const out: string[] = [];
    const check = (name: string, box: DOMRect) => {
      if (box.width < 1 || box.height < 1) return;
      const column = Math.floor((box.left + 0.5) / layout.pageWidth) * layout.pageWidth;
      const end = column + layout.pageWidth - layout.gap / 2;
      if (box.left < column + layout.gap / 2 - 1 || box.right > end + 1 || box.top < -1 || box.bottom > layout.height + 1 || box.right > total + 1) {
        out.push(`${name} ${[box.left, box.right, box.top, box.bottom].map(Math.round)}`);
      }
    };
    for (const node of doc.querySelectorAll("img,svg,td,th")) for (const box of node.getClientRects()) check(node.nodeName, box);
    const range = doc.createRange();
    const walker = doc.createTreeWalker(doc.body, 4);
    while (walker.nextNode()) {
      range.selectNodeContents(walker.currentNode);
      for (const box of range.getClientRects()) check(walker.currentNode.data.trim().slice(0, 20), box);
    }
    return out;
  };
};

/** A blank page of a real origin with the library in the global `E`. Fails if the page throws. */
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("http://epub.test/**", (route) =>
      route.fulfill(route.request().url().endsWith(".css")
        ? { contentType: "text/css", body: "p { color: rgb(1, 2, 3) }", headers: { "access-control-allow-origin": "*" } }
        : { contentType: "text/html", body: "<!DOCTYPE html><style>body{margin:0}</style><body></body>" }));
    await page.goto("http://epub.test/");
    await page.addScriptTag({ content: code });
    await page.evaluate(helpers);
    await use(page);
    expect(errors).toEqual([]);
  },
});

const WORDS = "lantern harbour orchard letter staircase river clockmaker garden bridge window traveller kettle market chimney ferry mountain notebook violin cellar meadow a of the and in it by to".split(" ");

/** The same words for the same seed. */
export const words = (count: number, seed = 1): string =>
  Array.from({ length: count }, (_, i) => WORDS[(i * 7919 * seed + ((i * i) % 97)) % WORDS.length]).join(" ");

export const paragraphs = (count: number, seed = 1): string =>
  Array.from({ length: count }, (_, i) => `<p>${words(20 + ((i * 37 * seed) % 90), i + seed)}.</p>`).join("\n");

export const html = (body: string, css = ""): string => `<!DOCTYPE html><html><head><style>${css}</style></head><body>${body}</body></html>`;
