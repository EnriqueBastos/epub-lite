import type { Reader } from "../helpers/harness";
import { DESKTOP, expect, test } from "./setup";

const turnAtOnce = (reader: Reader, way: "next" | "prev", times: number) =>
  reader.call(async ({ way, times }) => {
    const { T, R } = window as any;
    T.log.length = 0;
    await Promise.all(Array.from({ length: times }, () => T.rendition[way]()));
    return R.relocations() as number[][];
  }, { way, times });

test("many calls to next() at once turn as many pages", async ({ openOurs }) => {
  const reader = await openOurs("novel", { viewport: DESKTOP });
  const forward = await turnAtOnce(reader, "next", 25);
  expect(new Set(forward.map(String)).size).toBe(25);
  const back = await turnAtOnce(reader, "prev", 24);
  expect(back).toEqual(forward.slice(0, -1).reverse());
});

test("a page turn is one write of the scroll position and one location", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-03.xhtml" });
  const work = await reader.call(async () => {
    const { T } = window as any;
    await T.sleep(500);
    const { manager } = T.rendition;
    const calls = { scrollTo: 0, currentLocation: 0 };
    for (const name of ["scrollTo", "currentLocation"] as const) {
      const original = manager[name];
      manager[name] = (...args: unknown[]) => { calls[name]++; return original.apply(manager, args); };
    }
    const before = T.relocations();
    await T.rendition.next();
    const reportedAtOnce = T.relocations() - before;
    await T.sleep(200);
    return { ...calls, reportedAtOnce, reported: T.relocations() - before };
  });
  expect(work).toEqual({ scrollTo: 1, currentLocation: 1, reportedAtOnce: 1, reported: 1 });
});

test("pages do not drift on a zoomed screen of an odd width", async ({ browser, server }) => {
  const context = await browser.newContext({ viewport: { width: 713, height: 533 }, deviceScaleFactor: 1.25 });
  const page = await context.newPage();
  await page.goto(server.host("ours"));
  const pages = await page.evaluate(async (url) => {
    const { T } = window as any;
    await T.open(url, { target: "chapter-02.xhtml", options: { spread: "none" } });
    const { container, layout } = T.rendition.manager;
    const seen = [];
    for (let i = 0; i < 8 && T.last().start.index === 2; i++) {
      const isInPlace = Math.abs(container.scrollLeft - i * layout.delta) < 1;
      seen.push({ isInPlace, clipped: T.pieces().filter((piece: any) => piece.clipped).length });
      await T.next();
    }
    return seen;
  }, server.book("novel"));
  expect(pages.length).toBeGreaterThan(3);
  expect(pages).toEqual(pages.map(() => ({ isInPlace: true, clipped: 0 })));
  await context.close();
});

const RECORD_CHAPTERS = `
  window.rendered = [];
  window.hooked = [];
  rendition.on("rendered", (section) => rendered.push(section.index));
  rendition.hooks.content.register((contents) => { hooked.push(contents.sectionIndex); });`;

test("only the chapter on screen is public, with one prepared at each side", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-04.xhtml", setup: RECORD_CHAPTERS });
  await expect.poll(() => reader.call(() => (window as any).hooked.length)).toBe(3);
  const state = await reader.call(() => {
    const { T, rendered, hooked } = window as any;
    const { container, views } = T.rendition.manager;
    return {
      views: T.rendition.views().length,
      contents: T.rendition.getContents().length,
      rendered,
      hooked: [...hooked].sort(),
      roomTakenByOthers: container.scrollWidth - views.first().width(),
    };
  });
  expect(state).toEqual({ views: 1, contents: 1, rendered: [4], hooked: [3, 4, 5], roomTakenByOthers: 0 });
  await reader.do("display", "chapter-05.xhtml");
  expect(await reader.call(() => (window as any).rendered)).toEqual([4, 5]);
});

test("nothing is prepared with preload: false", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-04.xhtml", options: { preload: false } });
  await reader.call(() => (window as any).T.sleep(1500));
  expect(await reader.call(() => (window as any).R.loadedChapters())).toBe(1);
});

test("the page stays on screen until the next chapter is ready", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-02.xhtml", options: { preload: false } });
  const { blankFrames, frames } = await reader.call(() => {
    const { T } = window as any;
    return T.watchBlank(() => T.rendition.display("chapter-06.xhtml"));
  });
  expect(frames).toBeGreaterThan(2);
  expect(blankFrames).toBe(0);
});

test("the neighbours are not prepared until the new chapter has been painted", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-02.xhtml" });
  const isPaintedWhenAsked = await reader.call(async () => {
    const { T } = window as any;
    await T.sleep(1500);
    let isPainted = false;
    const asked: boolean[] = [];
    window.requestIdleCallback = (task) => {
      asked.push(isPainted);
      return window.setTimeout(task);
    };
    T.rendition.on("relocated", () => requestAnimationFrame(() => { isPainted = true; }));
    await T.rendition.display("chapter-03.xhtml");
    await T.sleep(1000);
    return asked;
  });
  expect(isPaintedWhenAsked.length).toBeGreaterThan(0);
  expect(isPaintedWhenAsked).not.toContain(false);
});
