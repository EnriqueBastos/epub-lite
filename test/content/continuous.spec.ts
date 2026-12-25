import { zip } from "../helpers/zip.mjs";
import { expect, html, paragraphs, test } from "./page";

declare const E: any;

const CHAPTERS = 24;
const book = (direction = "ltr") => {
  const ids = Array.from({ length: CHAPTERS }, (_, i) => `c${i}`);
  const files: Record<string, string> = {
    mimetype: "application/epub+zip",
    "META-INF/container.xml": `<container xmlns="urn:oasis:names:tc:opendocument:xmlns:container" version="1.0"><rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`,
    "book.opf": `<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">x</dc:identifier><dc:title>T</dc:title><dc:language>en</dc:language></metadata><manifest>${ids.map((id) => `<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`).join("")}</manifest><spine page-progression-direction="${direction}">${ids.map((id) => `<itemref idref="${id}"/>`).join("")}</spine></package>`,
  };
  ids.forEach((id, i) => {
    files[`${id}.xhtml`] = html(`<h1>Chapter ${i}</h1>${paragraphs(3 + ((i * 5) % 11), i + 1)}`, direction === "rtl" ? "html{direction:rtl}" : "")
      .replace("<!DOCTYPE html><html>", `<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml">`);
  });
  return zip(Object.entries(files).map(([name, data]) => ({ name, data, store: name === "mimetype" }))).toString("base64");
};

const open = async ({ data, options, at }: any) => {
  const w = window as any;
  document.body.innerHTML = `<div id="v" style="width:${options.width}px;height:${options.height}px"></div>`;
  w.book = new E.Book(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)).buffer);
  w.r = w.book.renderTo("v", { manager: "continuous", ...options });
  await w.r.display(at);
  /** Where the page on screen is, counting from the first page of the book, and how far from a whole one. */
  w.where = () => {
    const { manager, location } = w.r;
    const view = manager.visible()[0];
    const page = manager.layout.pageWidth, box = manager.container.getBoundingClientRect(), place = view.element.getBoundingClientRect();
    const inside = (manager.settings.direction === "rtl" ? place.right - box.right : box.left - place.left) / page;
    return { index: view.index, inside: Math.round(inside), off: Math.abs(inside - Math.round(inside)) * page, pages: Math.round(place.width / page), cfi: location.start.cfi };
  };
};

for (const [name, direction, options] of [
  ["one page", "ltr", { width: 400, height: 500 }],
  ["spreads", "ltr", { width: 1001, height: 500 }],
  ["one page, rtl", "rtl", { width: 400, height: 500 }],
  ["spreads that snap", "ltr", { width: 1000, height: 500, snap: true }],
] as const) {
  test(`turns every page of the book and back: ${name}`, async ({ page }) => {
    await page.evaluate(open, { data: book(direction), options: { flow: "paginated", ...options } });
    const { forth, back, count, errors, atEnd } = await page.evaluate(async () => {
      const { r, where } = window as any;
      const forth = [where()], errors: string[] = [];
      let count = 0;
      const { divisor } = r.manager.layout;
      const pages: Record<number, number> = {};
      const total = (at: any) => { let sum = at.inside; for (let i = 0; i < at.index; i++) sum += pages[i]; return sum; };
      for (let i = 0; i < 400; i++) {
        for (const view of r.manager.views.all()) pages[view.index] = Math.round(view.width() / r.manager.layout.pageWidth);
        await r.next();
        for (const view of r.manager.views.all()) pages[view.index] = Math.round(view.width() / r.manager.layout.pageWidth);
        const now = where(), last = forth.at(-1);
        count = Math.max(count, document.querySelectorAll("iframe").length);
        if (now.cfi === last.cfi) break;
        const moved = total(now) - total(last);
        if (now.off > 1 || moved > divisor || moved < 1 || (moved < divisor && !r.location.atEnd)) errors.push(JSON.stringify([last, now]));
        forth.push(now);
      }
      const { atEnd } = r.location;
      const back = [];
      for (let i = 1; i < forth.length; i++) {
        await r.prev();
        back.unshift(where().cfi);
      }
      return { forth: forth.map(({ cfi }) => cfi), back, count, errors, atEnd };
    });
    expect(errors).toEqual([]);
    expect(atEnd).toBe(true);
    expect(forth.length).toBeGreaterThan(CHAPTERS / 2);
    expect(back).toEqual(forth.slice(0, -1));
    expect(count).toBeLessThan(12);
  });
}

test("scrolling up through chapters never moves the text by itself", async ({ page }) => {
  await page.setViewportSize({ width: 500, height: 600 });
  await page.evaluate(open, { data: book(), options: { flow: "scrolled", width: 500, height: 600 }, at: "c14.xhtml" });
  await page.evaluate(() => {
    const w = window as any;
    w.moves = [];
    let last: any;
    const step = () => {
      const y = (it: any) => it.p.getBoundingClientRect().top + it.view.element.getBoundingClientRect().top;
      if (last?.p.isConnected && last.view.contents) w.moves.push(y(last) - last.y);
      const view = w.r.manager.visible()[0];
      const p = [...(view?.contents?.document.querySelectorAll("p") ?? [])].find((node: any) => y({ p: node, view }) > 50);
      last = p && { p, view, y: y({ p, view }) };
      requestAnimationFrame(step);
    };
    step();
  });
  await page.mouse.move(200, 300);
  const seen = new Set<number>();
  let frames = 0;
  for (const way of [-1, 1]) {
    for (let i = 0; i < 70; i++) {
      await page.mouse.wheel(0, way * 300);
      await page.waitForTimeout(25);
      const state = await page.evaluate(() => ({ index: (window as any).r.manager.visible()[0].index, frames: document.querySelectorAll("iframe").length }));
      seen.add(state.index);
      frames = Math.max(frames, state.frames);
    }
    const moves: number[] = await page.evaluate(() => (window as any).moves.splice(0));
    // Several wheel events can be in one frame, but never one that goes the other way
    expect(Math.max(...moves.map((move) => move * way))).toBeLessThan(2);
  }
  expect(seen.size).toBeGreaterThan(4);
  expect(frames).toBeLessThan(12);
});

test.describe("touch", () => {
  test.use({ hasTouch: true, viewport: { width: 400, height: 500 } });

  test("moving with the finger stops at a whole page, told once", async ({ page }) => {
    await page.evaluate(open, { data: book(), options: { flow: "paginated", width: 400, height: 500, snap: true }, at: "c5.xhtml" });
    await page.evaluate(() => {
      const w = window as any;
      w.told = 0;
      w.r.on("relocated", () => w.told++);
    });
    const protocol = await page.context().newCDPSession(page);
    const drag = async (from: number, to: number) => {
      const touch = (type: string, x?: number) => protocol.send("Input.dispatchTouchEvent", { type: type as any, touchPoints: x === undefined ? [] : [{ x, y: 250 }] });
      const before = await page.evaluate(() => (window as any).where());
      await touch("touchStart", from);
      for (let i = 1; i <= 12; i++) {
        await touch("touchMove", from + ((to - from) * i) / 12);
        await page.waitForTimeout(15);
      }
      await touch("touchEnd");
      await page.waitForTimeout(900);
      const after = await page.evaluate(() => ({ ...(window as any).where(), told: (window as any).told }));
      await page.evaluate(() => ((window as any).told = 0));
      return { off: after.off < 1, told: after.told, changed: after.cfi !== before.cfi, cfi: after.cfi, before: before.cfi };
    };
    const forth = await drag(350, 100), back = await drag(50, 300);
    expect(forth).toMatchObject({ off: true, told: 1, changed: true });
    expect(back).toMatchObject({ off: true, told: 1, changed: true, cfi: forth.before });
  });
});

test("keeps the place on resize, and leaves nothing behind", async ({ page }) => {
  await page.evaluate(open, { data: book(), options: { flow: "paginated", width: 400, height: 500 }, at: "c7.xhtml" });
  const result = await page.evaluate(async () => {
    const { r, where } = window as any;
    await r.next();
    const before = where();
    document.getElementById("v")!.style.width = "700px";
    r.resize(700, 500);
    await new Promise((done) => setTimeout(done, 400));
    const range = r.getRange(before.cfi), view = r.manager.views.all().find((item: any) => item.index === before.index);
    const box = range.getBoundingClientRect(), left = box.left + view.element.getBoundingClientRect().left;
    const visible = left >= -1 && left < 700;
    r.destroy();
    return { index: before.index, visible, left: document.querySelectorAll("iframe,.epub-container").length };
  });
  expect(result).toEqual({ index: 7, visible: true, left: 0 });
});
