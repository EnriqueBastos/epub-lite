import { expect, html, paragraphs, test, words } from "./page";

declare const chapter: any, overflowing: any, frames: any;

const svg = (width: number, height: number) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="teal"/></svg>`)}`;

const difficult = `<h1>${words(4)}</h1>${paragraphs(3)}
  <h2>Pictures</h2><img src="${svg(1600, 900)}"/>${paragraphs(2)}<img src="${svg(500, 2400)}"/>
  <p><img src="${svg(900, 700)}" style="width:900px;height:700px"/></p>
  <p>https://example.com/${"a-very-long-address-without-a-place-to-break".repeat(6)}</p>
  <pre>${"const value = compute(first, second, third); ".repeat(6)}\n  indented</pre>
  <table border="1">${`<tr>${`<td>${words(2)}</td>`.repeat(8)}</tr>`.repeat(6)}</table>
  <div style="width:900px;background:#eee">${words(60)}</div>${paragraphs(4)}`;

for (const [width, height] of [[390, 700], [401.5, 600], [1001, 620], [1337, 801]]) {
  test(`nothing is cut or goes to another page at ${width}x${height}`, async ({ page }) => {
    const out = await page.evaluate(async ({ source, width, height }) => overflowing(await chapter(source, { width, height })), { source: html(difficult), width, height });
    expect(out).toEqual([]);
  });
}

test("pictures keep their proportions and headings their text", async ({ page }) => {
  const result = await page.evaluate(async (source) => {
    const it = await chapter(source, { width: 390, height: 700 });
    const page = (element: Element) => Math.floor(element.getBoundingClientRect().left / it.layout.pageWidth);
    return {
      ratios: [...it.doc.images].map((img: any) => +(img.width / img.height).toFixed(1)),
      heading: [...it.doc.querySelectorAll("h1,h2")].map((h: any) => page(h.nextElementSibling) - page(h)),
    };
  }, html(difficult));
  expect(result).toEqual({ ratios: [1.8, 0.2, 1.3], heading: [0, 0] });
});

test("the last of 200 pages starts exactly where it should", async ({ page }) => {
  for (const width of [371.33, 401.5, 999.9]) {
    const { count, drift } = await page.evaluate(async ({ source, width }) => {
      const it = await chapter(source, { width, height: 300 });
      const { pageWidth, gap } = it.layout;
      const lefts = [...it.doc.querySelectorAll("p")].flatMap((p: any) => [...p.getClientRects()].map((box) => box.left));
      return { count: Math.max(...lefts) / pageWidth, drift: Math.max(...lefts.map((left) => Math.abs(((left - gap / 2) / pageWidth) - Math.round((left - gap / 2) / pageWidth)) * pageWidth)) };
    }, { source: html(paragraphs(700)), width });
    expect(count).toBeGreaterThan(200);
    expect(drift).toBeLessThan(0.1);
  }
});

test("the styles of the book win over the defaults", async ({ page }) => {
  const style = await page.evaluate(async (source) => {
    const { doc } = await chapter(source);
    const of = (selector: string) => getComputedStyle(doc.querySelector(selector)!);
    return [of("h2").breakAfter, of("p").overflowWrap, of("p").orphans];
  }, html("<h2>a</h2><p>b</p>", "h2{break-after:auto} p{overflow-wrap:normal;orphans:4}"));
  expect(style).toEqual(["auto", "normal", "4"]);
});

test("another size replaces the layout before it", async ({ page }) => {
  const [paged, scrolled] = await page.evaluate(async (source) => {
    const it = await chapter(source);
    const state = () => ({ columns: getComputedStyle(it.doc.body).columnWidth, styles: it.doc.querySelectorAll("style").length });
    const paged = state();
    it.layout.flow("scrolled");
    it.layout.calculate(500, 600);
    it.layout.format(it.contents, undefined, "vertical");
    await frames();
    return [paged, state()];
  }, html(paragraphs(5)));
  expect(paged.columns).not.toBe("auto");
  expect(scrolled.columns).toBe("auto");
  expect(scrolled.styles).toBe(paged.styles);
});

const wideTable = html(`<table>${`<tr>${"<td>value123</td>".repeat(9)}</tr>`.repeat(6)}</table>${paragraphs(2)}`, "td{border:1px solid;padding:4px}");

test("a table of nine columns fits in a phone without cutting its words", async ({ page }) => {
  const { cut, out } = await page.evaluate(async (source) => {
    const it = await chapter(source, { width: 390, height: 700 });
    const range = it.doc.createRange();
    const lines = (cell: Element) => (range.selectNodeContents(cell), range.getClientRects().length);
    return { cut: [...it.doc.querySelectorAll("td")].filter((cell: any) => lines(cell) > 1).length, out: overflowing(it) };
  }, wideTable);
  expect(cut).toBe(0);
  expect(out).toEqual([]);
});

test("a table that had been made to fit still does with larger text", async ({ page }) => {
  const out = await page.evaluate(async (source) => {
    const it = await chapter(source, { width: 390, height: 700 });
    it.contents.setStyles({ "font-size": "220%" });
    it.contents.textWidth();
    return [...it.doc.querySelectorAll("table")].map((table: any) => table.getClientRects()[0].width <= 390);
  }, wideTable);
  expect(out).toEqual([true]);
});

const cover = '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 800 1200"><rect width="800" height="1200"/></svg>';

const boxOfDrawing = (page: any, source: string) =>
  page.evaluate(async (chapterSource: string) => {
    const { doc } = await chapter(chapterSource, { width: 390, height: 844 });
    const [box, drawing] = ["svg", "rect"].map((name) => doc.querySelector(name).getBoundingClientRect());
    return { height: box.height, width: drawing.width, above: drawing.top, below: 844 - drawing.bottom, pages: doc.querySelector("svg").getClientRects().length };
  }, source);

test("a cover is in the middle of its page, as large as it can be", async ({ page }) => {
  const { width, above, below, pages } = await boxOfDrawing(page, html(cover));
  expect(pages).toBe(1);
  expect(width).toBeGreaterThan(340);
  expect(above).toBeGreaterThan(80);
  expect(Math.abs(above - below)).toBeLessThan(50);
});

test("a picture among text has no blank around its drawing", async ({ page }) => {
  const { height, width } = await boxOfDrawing(page, html(`${paragraphs(1)}<div>${cover}</div>${paragraphs(1)}`));
  expect(Math.abs(height - width * 1.5)).toBeLessThan(2);
});

/** A figure of 300px and its caption after a text that leaves some room for it. */
const figureAfter = (page: any, room: number) =>
  page.evaluate(async ({ source, left }: any) => {
    const { doc, contents, layout } = await chapter(source, { width: 390, height: 844 });
    const text = doc.querySelector("div");
    const inner = parseFloat(getComputedStyle(doc.body).height) - 2 * parseFloat(getComputedStyle(doc.body).paddingTop);
    text.style.height = `${inner - left}px`;
    contents.setStyles({ "font-size": "16px" });
    contents.textWidth();
    const [picture, caption] = ["img", "figcaption"].map((name) => doc.querySelector(name).getBoundingClientRect());
    const pageOf = ({ left: x }: DOMRect) => Math.floor(x / layout.pageWidth);
    return { height: Math.round(picture.height), ratio: +(picture.width / picture.height).toFixed(2), pages: [pageOf(picture), pageOf(caption)] };
  }, { source: html(`<div></div><figure><img src="${svg(300, 300)}"/><figcaption>A caption</figcaption></figure><p>after</p>`, "figure{margin:0}"), left: room });

test("a figure that lacks a little room gets smaller instead of leaving a hole", async ({ page }) => {
  const { height, ratio, pages } = await figureAfter(page, 300);
  expect(pages).toEqual([0, 0]);
  expect(height).toBeLessThan(300);
  expect(height).toBeGreaterThanOrEqual(240);
  expect(ratio).toBe(1);
});

test("a figure that lacks more, or nothing, is left as it is", async ({ page }) => {
  expect(await figureAfter(page, 200)).toEqual({ height: 300, ratio: 1, pages: [1, 1] });
  expect(await figureAfter(page, 400)).toEqual({ height: 300, ratio: 1, pages: [0, 0] });
});

test("the pages of a fixed spread are in the middle of its height, next to each other", async ({ page }) => {
  const boxes = await page.evaluate(async (source) => {
    const { contents, doc } = await chapter(source, { width: 410, height: 1180 });
    return ["page-spread-left", "page-spread-right"].map((side) => {
      contents.viewport({ width: 600, height: 800 });
      contents.fit(410, 1180, { properties: [side] });
      const { left, right, top, bottom } = doc.body.getBoundingClientRect();
      return [left, right, top, 1180 - bottom].map(Math.round);
    });
  }, html("<div>page</div>", "body{margin:0}"));
  for (const [left, right, top, bottom] of boxes) {
    expect([left, right]).toEqual([0, 410]);
    expect(top).toBeGreaterThan(300);
    expect(Math.abs(top - bottom)).toBeLessThanOrEqual(1);
  }
});
