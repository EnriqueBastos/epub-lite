import { expect, html, paragraphs, test, words } from "./page";

declare const E: any, chapter: any;

const mixed = `<h1>One</h1>${paragraphs(12)}
  <div style="float:left;width:40%">${words(30)}</div>${paragraphs(6, 3)}
  <table><tr><td>${words(12)}</td><td>${words(50, 2)}</td></tr><tr><td>${words(40, 3)}</td><td>${words(5)}</td></tr></table>
  <p>${words(30)} <b>${words(3)}</b> ${words(200, 5)} <i>${words(20)}</i></p>${paragraphs(25, 5)}`;

const modes = [
  { name: "ltr", options: {}, css: "" },
  { name: "ltr, two columns", options: { width: 1001, height: 500 }, css: "" },
  { name: "rtl", options: { direction: "rtl" }, css: "html{direction:rtl}" },
  { name: "vertical-rl", options: { direction: "rtl", width: 600, height: 500 }, css: "html{writing-mode:vertical-rl}" },
];

for (const { name, options, css } of modes) {
  test(`the same CFIs as epub.js: ${name}`, async ({ page }) => {
    const { pages, different } = await page.evaluate(async ({ source, options }) => {
      const it = await chapter(source, options);
      // epub.js moves the start of a range by the blanks it trims, and splits only at spaces; the rest is as published
      class Original extends E.OriginalMapping {
        splitTextNodeIntoRanges(node: Text) {
          const ranges: Range[] = [];
          for (const match of node.data.matchAll(/[^ \t\r\n\f]+/g)) {
            const range = node.ownerDocument.createRange();
            range.setStart(node, ranges.length ? match.index : 0);
            range.setEnd(node, match.index + match[0].length);
            ranges.push(range);
          }
          return ranges;
        }
      }
      const args = [it.layout.props, it.direction, it.axis];
      const original = new (Original as any)(...args), ours = new E.Mapping(...args);
      const different: unknown[] = [];
      for (const [start, end] of it.pages) {
        const a = original.page(it.contents, "/6/4", start, end), b = ours.page(it.contents, "/6/4", start, end);
        if (a.start !== b.start || a.end !== b.end) different.push([start, a, b]);
      }
      return { pages: it.pages.length, different };
    }, { source: html(mixed, css), options });
    expect(pages).toBeGreaterThan(4);
    expect(different).toEqual([]);
  });
}

for (const [name, text] of [["Japanese", "静かな港で古い灯台を見つめていた。"], ["Thai", "ภาษาไทยไม่มีช่องว่างระหว่างคำ"]]) {
  test(`one long ${name} paragraph: each page starts at its first character`, async ({ page }) => {
    const pages = await page.evaluate(async (source) => {
      const it = await chapter(source);
      const mapping = new E.Mapping(it.layout.props, "ltr", "horizontal");
      return it.pages.map(([from, to]: number[]) => {
        const pair = mapping.page(it.contents, "/6/4", from, to);
        const start = it.contents.range(pair.start), end = it.contents.range(pair.end);
        const box = (offset: number) => {
          const range = it.doc.createRange();
          range.setStart(start.startContainer, offset);
          range.setEnd(start.startContainer, offset + 1);
          return range.getBoundingClientRect().left;
        };
        const first = start.startOffset, last = end.startOffset, { length } = start.startContainer;
        return { first, last, length, starts: box(first) >= from, before: !first || box(first - 1) < from, ends: box(last - 1) < to, after: last >= length || box(last) >= to };
      });
    }, html(`<p>${text.repeat(300)}</p>`));
    expect(pages.length).toBeGreaterThan(4);
    for (const { starts, ends, before, after } of pages) expect({ starts, ends, before, after }).toEqual({ starts: true, ends: true, before: true, after: true });
    pages.slice(1).forEach((item: any, i: number) => expect(item.first).toBe(pages[i].last));
  });
}

test("text that is not shown is never where a page starts or ends", async ({ page }) => {
  const hidden = await page.evaluate(async (source) => {
    const out: unknown[] = [];
    for (const direction of ["ltr", "rtl"]) {
      const it = await chapter(source.replace("DIR", direction), { direction });
      const mapping = new E.Mapping(it.layout.props, direction, "horizontal");
      let last = 0;
      for (const [from, to] of it.pages) {
        const pair = mapping.page(it.contents, "/6/4", from, to);
        const nodes = [pair.start, pair.end].map((cfi) => it.contents.range(cfi).startContainer.parentElement);
        const order = nodes.map((node) => [...it.doc.querySelectorAll("p")].indexOf(node));
        if (nodes.some((node) => !node.getClientRects().length) || order[0] > order[1] || order[0] < last) out.push([direction, from, pair]);
        last = order[1];
      }
    }
    return out;
  }, html(`${paragraphs(12)}<p style="display:none">${words(40)}</p>${paragraphs(12)}<div hidden>${paragraphs(9)}</div>${paragraphs(9)}`, "html{direction:DIR}"));
  expect(hidden).toEqual([]);
});

test("scrolled: the first and the last line on screen", async ({ page }) => {
  const errors = await page.evaluate(async (source) => {
    const it = await chapter(source, { flow: "scrolled", height: 437 });
    const mapping = new E.Mapping(it.layout.props, "ltr", "vertical");
    const errors: unknown[] = [];
    const text = it.contents.textHeight();
    const box = (cfi: string, side: number) => {
      const { startContainer, startOffset } = it.contents.range(cfi), range = it.doc.createRange();
      range.setStart(startContainer, startOffset - side);
      range.setEnd(startContainer, startOffset - side + 1);
      return range.getBoundingClientRect();
    };
    for (const [from, to] of it.pages) {
      const pair = mapping.page(it.contents, "/6/4", from, to);
      const start = box(pair.start, 0), end = box(pair.end, 1);
      // At most the space between two paragraphs and a line are left out
      if (start.bottom <= from || start.top > from + 45 || end.top >= to || end.bottom < Math.min(to, text) - 45) errors.push([from, to, start.top, end.bottom]);
    }
    return errors;
  }, html(paragraphs(40)));
  expect(errors).toEqual([]);
});

test("a page with only a picture, and a chapter without text", async ({ page }) => {
  const result = await page.evaluate(async (svg) => {
    const picture = await chapter(`<p>Before.</p>${svg}`);
    const mapping = new E.Mapping(picture.layout.props, "ltr", "horizontal");
    const last = picture.pages.at(-1);
    const empty = await chapter("<body></body>");
    return {
      node: picture.contents.range(mapping.page(picture.contents, "/6/4", ...last).start).startContainer.nodeName,
      empty: typeof mapping.page(empty.contents, "/6/4", 0, 400).start,
    };
  }, `<svg style="break-before:column;display:block" width="100" height="100"></svg>`);
  expect(result).toEqual({ node: expect.stringMatching(/svg|body/i), empty: "string" });
});
