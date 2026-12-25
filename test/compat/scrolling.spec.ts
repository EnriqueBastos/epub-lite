import { cfiError, expect, test, type Reader, type Truth } from "../helpers/harness";

/** The first and last line can be cut in half while scrolling, and count as visible or not. */
const CHARACTERS_IN_A_LINE = 50;

function expectNear(truth: Truth, label: string) {
  const { start, end } = cfiError(truth);
  expect.soft(start, `${label}: characters from the start CFI to the first text`).toBeLessThan(CHARACTERS_IN_A_LINE);
  expect.soft(end, `${label}: characters from the end CFI to the last text`).toBeLessThan(CHARACTERS_IN_A_LINE);
}

/** The original can say "page 3 of 2" at the end of a chapter. */
const readPage = () => {
  const { start, end } = T.last();
  return { index: start.index, first: start.displayed.page, last: Math.min(end.displayed.page, end.displayed.total), total: start.displayed.total, text: T.pageText() };
};

const scrollBy = (distance: number) => T.scrollBy(T.scroller(), distance);

const scrollQuietly = (distance: number) => {
  T.scroller().scrollBy(0, distance);
  return T.sleep(300);
};

const readTruth = (reader: Reader): Promise<Truth> => reader.call(() => T.truth(T.last()));

async function expectSamePage(original: Reader, ours: Reader, label: string) {
  expect.soft(await ours.call(readPage), label).toEqual(await original.call(readPage));
  expectNear(await readTruth(ours), label);
}

for (const flow of ["scrolled-doc", "scrolled"]) {
  // On a touch screen: elsewhere ours keeps room for the scroll bar, which the original lets cover the text
  test(`flow ${flow}`, async ({ both }) => {
    const { original, ours } = await both("novel", { target: "chapter-02.xhtml", mobile: true, options: { flow } });
    const inBoth = (action: (reader: Reader) => Promise<unknown>) => Promise.all([action(original), action(ours)]);
    await expectSamePage(original, ours, "at the top");
    // The original does not report the first scroll after a chapter is shown
    await inBoth((reader) => reader.call(scrollQuietly, 1));
    for (const distance of [500, 1000, 1500]) {
      await inBoth((reader) => reader.call(scrollBy, 500));
      await expectSamePage(original, ours, `${distance} pixels down`);
    }
    await inBoth((reader) => reader.call(scrollQuietly, 100_000));
    await expectSamePage(original, ours, "at the bottom");
    await inBoth((reader) => reader.do("next"));
    await expectSamePage(original, ours, "in the next chapter");
    await inBoth((reader) => reader.do("prev"));
    expect.soft((await ours.do("last")).start.index, "back").toBe((await original.do("last")).start.index);
  });
}

test("the first scroll after a chapter is shown is reported", async ({ open }) => {
  const reader = await open("ours", "novel", { target: "chapter-02.xhtml", options: { flow: "scrolled-doc" } });
  const before = await reader.do<number>("relocations");
  await reader.call(scrollQuietly, 900);
  expect(await reader.do<number>("relocations")).toBe(before + 1);
});

test("flow scrolled-continuous starts at the chapter asked for", async ({ open }) => {
  const reader = await open("ours", "novel", { target: "chapter-02.xhtml", options: { flow: "scrolled-continuous", manager: "continuous" } });
  await reader.do("sleep", 1000);
  const first = await reader.call(readPage);
  expect(first).toMatchObject({ index: 2, first: 1, text: expect.stringMatching(/^A Letter Without a Stamp/) });
  for (const distance of [0, 700, 1400, 2100]) {
    if (distance) await reader.call(scrollBy, 700);
    expect.soft((await reader.call(readPage)).index).toBe(2);
    expectNear(await readTruth(reader), `${distance} pixels down`);
  }
});

/**
 * Scrolls down and checks that the words near the bottom moved up by that much, whatever was loaded or removed meanwhile.
 * Gives the parts of the book that are on screen.
 */
const scrollAndMeasure = async (distance: number) => {
  const keyOf = (piece: any) => piece.node.data + piece.key;
  const before = T.pieces().slice(-20, -10);
  T.scroller().scrollBy(0, distance);
  await T.sleep(150);
  const tops = new Map<string, number>(T.pieces().map((piece: any) => [keyOf(piece), piece.rect.top]));
  const moves = before.filter((piece: any) => tops.has(keyOf(piece))).map((piece: any) => piece.rect.top - tops.get(keyOf(piece))!);
  const isAtEnd = T.last().end.index === T.book.spine.length - 1;
  const hasJumped = !isAtEnd && moves.some((move: number) => Math.abs(move - distance) > 4);
  return { hasJumped, parts: T.frames().map(({ doc }: { doc: Document }) => doc.title) };
};

test("continuous scrolling goes through several chapters without a jump", async ({ open }) => {
  const reader = await open("ours", "epub2", { options: { flow: "scrolled-continuous", manager: "continuous" } });
  const seen = new Set<string>();
  for (let i = 0; i < 60; i++) {
    const { hasJumped, parts } = await reader.call(scrollAndMeasure, 400);
    parts.forEach((part: string) => seen.add(part));
    expect.soft(hasJumped, `step ${i}`).toBe(false);
  }
  expect([...seen]).toEqual(["Part 1", "Part 2", "Part 3", "Part 4", "Part 5"]);
});
