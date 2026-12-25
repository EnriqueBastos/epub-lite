import { expect, html, paragraphs, test, words } from "./page";

declare const E: any, chapter: any;

const modes = [
  { name: "ltr", options: {}, css: "" },
  { name: "rtl", options: { direction: "rtl" }, css: "html{direction:rtl}" },
  { name: "vertical-rl", options: { direction: "rtl", width: 600, height: 500 }, css: "html{writing-mode:vertical-rl}" },
];

for (const { name, options, css } of modes) {
  test(`marks cover each line once: ${name}`, async ({ page }) => {
    const result = await page.evaluate(async ({ source, options }) => {
      const it = await chapter(source, options);
      const pane = new E.Pane(it.frame, document.body);
      const all = it.doc.querySelectorAll("p");
      const range = it.doc.createRange();
      range.setStart(all[0].firstChild, 5);
      range.setEnd(all[6].firstChild, 30);
      pane.addMark(new E.Highlight(range, "hl", { someKey: "1" }, { fill: "yellow" }));
      await Promise.resolve();
      const frame = it.frame.getBoundingClientRect();
      const boxes = [...pane.element.querySelectorAll("rect")].map((rect: any) => rect.getBoundingClientRect());
      let overlaps = 0;
      boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => {
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) overlaps++;
      }));
      // The middle of every word is under a mark
      const text = all[3].firstChild, part = it.doc.createRange();
      let bare = 0;
      for (const match of text.data.matchAll(/\S+/g)) {
        part.setStart(text, match.index);
        part.setEnd(text, match.index + 1);
        const box = part.getBoundingClientRect();
        const x = frame.left + (box.left + box.right) / 2, y = frame.top + (box.top + box.bottom) / 2;
        if (!boxes.some((b) => b.left <= x && b.right >= x && b.top <= y && b.bottom >= y)) bare++;
      }
      const group = pane.element.querySelector("g");
      const attributes = [group.getAttribute("class"), group.dataset.someKey, group.getAttribute("fill")];
      pane.destroy();
      return { count: boxes.length, overlaps, bare, attributes, left: document.querySelectorAll("svg").length };
    }, { source: html(`${paragraphs(3)}<p>${words(20)} <b>${words(4)}</b> ${words(10)}</p>${paragraphs(10)}`, css), options });
    expect(result.count).toBeGreaterThan(6);
    expect(result).toMatchObject({ overlaps: 0, bare: 0, attributes: ["hl", "1", "yellow"], left: 0 });
  });
}

test.describe("input", () => {
  test.use({ hasTouch: true });

  test("a tap or a click is told once, and only on the mark", async ({ page }) => {
    const at = await page.evaluate(async (source) => {
      const it = await chapter(source);
      const pane = new E.Pane(it.frame, document.body);
      const range = it.doc.createRange();
      range.selectNodeContents(it.doc.querySelector("b"));
      const mark = pane.addMark(new E.Highlight(range, "hl"));
      const told: string[] = ((window as any).told = []);
      for (const type of ["click", "touchstart"]) mark.element.addEventListener(type, () => told.push(type));
      it.doc.addEventListener("click", () => told.push("chapter"));
      const on = range.getBoundingClientRect(), off = it.doc.querySelector("i").getBoundingClientRect();
      return { on: [on.left + 5, on.top + 5], off: [off.left + 5, off.top + 5] };
    }, html(`<p><b>marked words</b> and some more <i>without a mark</i></p>`));
    const told = () => page.evaluate(() => (window as any).told.splice(0));
    await page.touchscreen.tap(at.on[0], at.on[1]);
    await page.waitForTimeout(800);
    expect(await told()).toEqual(["click", "chapter"]);
    await page.mouse.click(at.on[0], at.on[1]);
    expect(await told()).toEqual(expect.arrayContaining(["click", "chapter"]));
    await page.mouse.click(at.off[0], at.off[1]);
    expect(await told()).toEqual(["chapter"]);
  });
});
