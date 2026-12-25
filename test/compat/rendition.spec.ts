import { DESKTOP, expect, place, test, type Location, type Visit } from "../helpers/harness";

/** The original can say "page 3 of 2" when scrolled. */
const readPage = async () => {
  const { start, end } = await T.rendition.currentLocation();
  return { index: start.index, first: start.displayed.page, last: Math.min(end.displayed.page, start.displayed.total), total: start.displayed.total, text: T.pageText() };
};

test("flow and spread can change while reading", async ({ both }) => {
  const { original, ours } = await both("epub2", { viewport: DESKTOP, target: "text/part3.html" });
  for (const code of ['rendition.spread("none")', 'rendition.spread("auto")', 'rendition.flow("scrolled-doc")', 'rendition.flow("paginated")']) {
    await Promise.all([original.do("run", code, 700), ours.do("run", code, 700)]);
    expect.soft(await ours.call(readPage), code).toEqual(await original.call(readPage));
  }
});

const resize = async () => {
  T.log.length = 0;
  const location = await T.act(() => T.rendition.resize(600, 500));
  await T.sleep(300);
  const { index, displayed } = T.last().start;
  return { index, displayed, isRelocated: !!location, isResized: T.log.some((entry: any) => entry.type === "resized") };
};

test("resize reports and lays out again", async ({ both }) => {
  const { original, ours } = await both("epub2", { target: "text/part2.html" });
  expect(await ours.call(resize)).toEqual(await original.call(resize));
});

const destroyBook = async () => {
  await T.next();
  await T.sleep(800);
  T.book.destroy();
  await T.sleep(500);
  return { blobs: T.blobs().live, elements: T.viewer().childElementCount, errors: T.errors };
};

test("destroy gives everything back", async ({ open }) => {
  const reader = await open("ours", "illustrated", { target: "plates-3.xhtml" });
  expect(await reader.call(destroyBook)).toEqual({ blobs: 0, elements: 0, errors: [] });
});

test("only the pictures in use are held in memory", async ({ open }) => {
  const reader = await open("ours", "illustrated");
  const held: number[] = [];
  for (let reading = 0; reading < 2; reading++) {
    await reader.do("display", "plates-1.xhtml");
    const visits = await reader.do<Visit[]>("walk", "next");
    expect(visits[visits.length - 1].location.atEnd).toBe(true);
    await reader.do("sleep", 800);
    held.push((await reader.do<{ live: number }>("blobs")).live);
  }
  expect(held[1], "a second reading holds no more than the first").toBeLessThanOrEqual(held[0]);
  expect(held[1]).toBeLessThan(45);
});

const openSecondBook = async (url: string) => {
  const element = document.body.appendChild(document.createElement("div"));
  const rendition = ePub(await (await fetch(url)).arrayBuffer()).renderTo(element, { width: 400, height: 500 });
  const relocated = new Promise((resolve) => rendition.on("relocated", resolve));
  await rendition.display(1);
  return T.plain(await T.within(relocated, 5000, null));
};

test("two books on one page", async ({ open, server }) => {
  const reader = await open("ours", "epub2", { viewport: DESKTOP, options: { width: 500, height: 600 } });
  const second = await reader.call(openSecondBook, server.book("names")) as Location;
  expect(second.start.href).toBe("%E7%AC%AC%E4%BA%8C%E7%AB%A0.xhtml");
  expect((await reader.do("next")).start).toMatchObject({ index: 0, displayed: { page: 2 } });
});

const turnAllAtOnce = async (turns: ("next" | "prev")[]) => {
  await Promise.all(turns.map((turn) => T.rendition[turn]()));
  await T.settle(200);
  return T.last();
};

test("impatient readers: many calls at once end in the right place", async ({ both }) => {
  const { original, ours } = await both("epub2");
  for (const turns of [Array(7).fill("next"), ["prev", "prev", "next", "prev"]] as ("next" | "prev")[][]) {
    const [theirs, mine] = [await original.call(turnAllAtOnce, turns), await ours.call(turnAllAtOnce, turns)] as Location[];
    expect.soft(place(mine)).toBe(place(theirs));
  }
});
