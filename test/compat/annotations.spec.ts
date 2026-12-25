import { expect, test, type Reader } from "../helpers/harness";

type Kind = "highlight" | "underline" | "mark";
interface Box { left: number; top: number; right: number; bottom: number }
interface Mark extends Box { fill: string | null; ref: string | null }

const SIDES = ["left", "top", "right", "bottom"] as const;
const TOLERANCE = 1.5;
const MARKS = 'svg [ref="my-mark"], svg .my-mark, a[ref="epubjs-mk"]';
const PARAGRAPH = 2;
const [START, LENGTH] = [3, 87];

const annotate = ([kind, paragraph, start, length]: [Kind, number, number, number]) => {
  const cfi = T.book.spine.get(2).cfiFromRange(T.paragraphRange(paragraph, start, length));
  T.clicks = [];
  T.rendition.on("markClicked", (clicked: string, data: any) => T.clicks.push([clicked, data?.note]));
  T.rendition.annotations[kind](cfi, { note: 7 }, () => T.clicks.push("callback"), "my-mark", { fill: "red" });
  return cfi;
};

const readMarks = (selector: string): Mark[] => [...T.viewer().querySelectorAll(selector)]
  .filter((mark) => mark.checkVisibility({ visibilityProperty: true }))
  .map((mark) => ({ ...mark.getBoundingClientRect().toJSON(), fill: mark.getAttribute("fill"), ref: mark.getAttribute("ref") }));

const boxOfText = ([paragraph, start, length]: number[]): Box => {
  const [{ map }] = T.frames();
  const rects = [...T.paragraphRange(paragraph, start, length).getClientRects()].map(map);
  return { left: Math.min(...rects.map((rect) => rect.left)), top: Math.min(...rects.map((rect) => rect.top)), right: Math.max(...rects.map((rect) => rect.right)), bottom: Math.max(...rects.map((rect) => rect.bottom)) };
};

function expectSameBox(actual: Box, expected: Box, label: string) {
  for (const side of SIDES) expect.soft(Math.abs(actual[side] - expected[side]), `${label}, ${side}: ${actual[side]} against ${expected[side]}`).toBeLessThan(TOLERANCE);
}

/** Highlights let clicks through to the text; the library has to pass them on to the mark. */
async function clicksOn(reader: Reader, kind: Kind, mark: Mark) {
  const isWide = mark.right - mark.left > 20;
  const x = isWide ? mark.left + 20 : (mark.left + mark.right) / 2;
  const y = kind === "mark" ? (mark.top + mark.bottom) / 2 : mark.top + 8;
  await reader.page.mouse.click(x, y);
  await reader.page.waitForTimeout(100);
  return reader.call(() => T.clicks);
}

for (const kind of ["highlight", "underline", "mark"] as const) {
  test(`annotations: ${kind}`, async ({ both }) => {
    const { original, ours } = await both("novel", { target: "chapter-02.xhtml" });
    const [their, own] = [await original.call(annotate, [kind, PARAGRAPH, START, LENGTH]), await ours.call(annotate, [kind, PARAGRAPH, START, LENGTH])];
    expect(own).toBe(their);
    await Promise.all([original.do("sleep", 100), ours.do("sleep", 100)]);
    const [theirs, mine] = [await original.call(readMarks, MARKS), await ours.call(readMarks, MARKS)];
    expect([theirs.length, mine.length]).toEqual([1, 1]);
    expect.soft([mine[0].fill, mine[0].ref]).toEqual([theirs[0].fill, theirs[0].ref]);
    expectSameBox(mine[0], theirs[0], "original");
    expect.soft(await clicksOn(ours, kind, mine[0]), "clicks").toEqual(await clicksOn(original, kind, theirs[0]));
  });

  test(`annotations come back with their chapter, and go when removed: ${kind}`, async ({ open }) => {
    const reader = await open("ours", "novel", { target: "chapter-02.xhtml" });
    const cfi = await reader.call(annotate, [kind, PARAGRAPH, START, LENGTH]);
    await reader.do("display", "chapter-05.xhtml");
    expect(await reader.call(readMarks, MARKS), "in another chapter").toHaveLength(0);
    await reader.do("display", "chapter-02.xhtml");
    expect(await reader.call(readMarks, MARKS), "back in its chapter").toHaveLength(1);
    await reader.do("run", `rendition.annotations.remove(${JSON.stringify(cfi)}, "${kind}")`);
    expect(await reader.call(readMarks, MARKS), "after removing it").toHaveLength(0);
  });
}

test("a highlight covers its text, also when the text size changes", async ({ open }) => {
  const reader = await open("ours", "novel", { target: "chapter-02.xhtml" });
  await reader.call(annotate, ["highlight", PARAGRAPH, START, LENGTH]);
  for (const size of ["100%", "120%"]) {
    await reader.do("run", `rendition.themes.fontSize("${size}")`, 600);
    const [mark] = await reader.call(readMarks, MARKS);
    expectSameBox(mark, await reader.call(boxOfText, [PARAGRAPH, START, LENGTH]), size);
  }
});
