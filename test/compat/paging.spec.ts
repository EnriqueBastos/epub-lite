import { bookName, byChapter, cfiError, DESKTOP, expect, hasWrongCfis, pageText, PHONE, place, REAL_BOOKS, test, type Reader, type Visit } from "../helpers/harness";

type Direction = "next" | "prev";
type Chapters = Map<number, Visit[]>;

const BOOKS = ["novel", "illustrated", "typography", "arabic", "vertical", "cjk", "epub2", "names", ...REAL_BOOKS];
const SCREENS = { phone: PHONE, desktop: DESKTOP };
const PAGE_LIMIT = 70;
/** A chapter inside the book, so that going back from it enters chapters by their last page. */
const START_OF_WAY_BACK = 7;
const HIDDEN_TOLERANCE = 2;

async function startWayBack(reader: Reader) {
  const last = await reader.call(() => T.book.spine.length - 1);
  await reader.do("display", Math.min(START_OF_WAY_BACK, last));
}

async function visitChapters(reader: Reader, direction: Direction): Promise<Chapters> {
  if (direction === "prev") await startWayBack(reader);
  return byChapter(await reader.do<Visit[]>("walk", direction, { limit: PAGE_LIMIT, content: true }));
}

const isBroken = ({ blank, stuck, stopped, pieces, pictures, splitHeadings }: Visit) =>
  blank || stuck || stopped || splitHeadings.length > 0 || pieces.some(({ clipped }) => clipped) || pictures.some(({ hidden }) => hidden > HIDDEN_TOLERANCE);

const isLastPage = ({ location: { start, end } }: Visit) => end.displayed.page >= start.displayed.total;

/** Going back, a chapter has to be entered by its last page: otherwise the pages after it were skipped. */
function countDefects(pages: Visit[], isEnteredBackwards: boolean) {
  const skipped = isEnteredBackwards && !isLastPage(pages[0]) ? 1 : 0;
  return skipped + pages.filter(isBroken).length;
}

const totalOf = ([{ location }]: Visit[]) => location.start.displayed.total;

const hasSamePages = (mine: Visit[], theirs: Visit[]) => mine.length === theirs.length && totalOf(mine) === totalOf(theirs);

function expectSamePages(mine: Visit[], theirs: Visit[], label: (visit: Visit) => string) {
  expect.soft(mine.map(label), "page numbers").toEqual(theirs.map(label));
  mine.forEach((visit, i) => {
    const { start, end } = theirs[i].location;
    const error = cfiError(visit.truth);
    if (visit.location.start.cfi !== start.cfi) expect.soft(error.start, `${place(visit.location)}: ${visit.location.start.cfi} instead of ${start.cfi}`).toBe(0);
    if (visit.location.end.cfi !== end.cfi) expect.soft(error.end, `${place(visit.location)}: ${visit.location.end.cfi} instead of ${end.cfi}`).toBe(0);
  });
}

/** Another number of pages is only right where the original shows a broken page and ours does not. */
function expectRepairedPages(mine: Visit[], theirs: Visit[], isEnteredBackwards: boolean) {
  const { index } = mine[0].location.start;
  expect.soft(countDefects(theirs, isEnteredBackwards), `chapter ${index}: ${mine.length} pages against ${theirs.length}, and the original has no defect there`).toBeGreaterThan(0);
  expect.soft(countDefects(mine, isEnteredBackwards), `chapter ${index}: defects in ours`).toBe(0);
}

/** The original numbers one page of vertical text as two, "1-2 of 5" up to "5-6 of 5". The first number is right. */
const firstPageOnly = ({ location: { start } }: Visit) => `${start.index} ${start.displayed.page}/${start.displayed.total}`;

function expectSameChapters(mine: Chapters, theirs: Chapters, { book, direction }: { book: string; direction: Direction }) {
  const indexes = [...theirs.keys()];
  const label = book === "vertical" ? firstPageOnly : (visit: Visit) => place(visit.location);
  expect([...mine.keys()], "chapters visited").toEqual(indexes);
  indexes.forEach((index, i) => {
    const [own, other] = [mine.get(index)!, theirs.get(index)!];
    const isCutShort = i === indexes.length - 1;
    if (hasSamePages(own, other)) expectSamePages(own, other, label);
    else if (!isCutShort) expectRepairedPages(own, other, direction === "prev" && i > 0);
  });
}

for (const book of BOOKS) {
  for (const [screen, viewport] of Object.entries(SCREENS)) {
    for (const direction of ["next", "prev"] as const) {
      test(`same pages, ${direction}: ${bookName(book)}, ${screen}`, async ({ both }) => {
        const { original, ours } = await both(book, { viewport });
        const [theirs, mine] = await Promise.all([visitChapters(original, direction), visitChapters(ours, direction)]);
        expectSameChapters(mine, theirs, { book, direction });
        const [theirWrong, ourWrong] = [theirs, mine].map((chapters) => [...chapters.values()].flat().filter(hasWrongCfis).length);
        test.info().annotations.push({ type: "pages with wrong CFIs", description: `original ${theirWrong}, ours ${ourWrong}` });
        expect.soft(ourWrong, "pages whose CFIs do not point at the text shown").toBe(0);
      });
    }
  }
}

test("vertical text: one page at a time", async ({ open }) => {
  const reader = await open("ours", "vertical");
  const visits = await reader.do<Visit[]>("walk", "next");
  expect(visits.filter(({ location: { start, end } }) => start.displayed.page !== end.displayed.page)).toEqual([]);
});

const summarizeSpread = (visit: Visit) => ({
  place: place(visit.location),
  lastChapter: visit.location?.end?.index,
  text: pageText(visit),
  sizes: visit.pictures?.map(({ size }) => size.map(Math.round)),
});

for (const [screen, viewport] of Object.entries(SCREENS)) {
  test(`fixed layout: same pages, ${screen}`, async ({ both }) => {
    const { original, ours } = await both("fixed", { viewport });
    for (const direction of ["next", "prev"]) {
      const [theirs, mine] = await Promise.all([original, ours].map((reader) => reader.do<Visit[]>("walk", direction, { content: true })));
      expect.soft(mine.map(summarizeSpread), direction).toEqual(theirs.map(summarizeSpread));
    }
  });
}

test("continuous manager, paginated: same reading order", async ({ both }) => {
  const { original, ours } = await both("epub2", { options: { manager: "continuous", flow: "paginated" } });
  const [theirs, mine] = await Promise.all([original, ours].map((reader) => reader.do<Visit[]>("walk", "next", { content: true })));
  expect(mine.map(pageText)).toEqual(theirs.map(pageText));
});
