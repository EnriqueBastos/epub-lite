import { fixture } from "../fixtures.mjs";
import { bookName, byChapter, cfiError, DESKTOP, expect, hasWrongCfis, isRealBook, pageText, PHONE, place, REAL_BOOKS, test, type Reader, type Size, type Visit } from "../helpers/harness";

const SMALL = { width: 320, height: 480 };
const LARGER_TEXT = 'rendition.themes.fontSize("140%")';
const HIDDEN_TOLERANCE = 2;
const FIXTURE_LIMIT = 260;
/** Real books are longer than what can be walked in one test. */
const REAL_BOOK_LIMIT = 120;

interface Case { book: string; screen: string; viewport: Size; setup?: string }

const everyBook = ["novel", "illustrated", "typography", "arabic", "vertical", "cjk", "epub2", "names", ...REAL_BOOKS];
const cases: Case[] = [
  ...everyBook.flatMap((book) => [{ book, screen: "phone", viewport: PHONE }, { book, screen: "desktop spread", viewport: DESKTOP }]),
  ...["epub2", "typography", "arabic"].map((book) => ({ book, screen: "small screen, 140% text", viewport: SMALL, setup: LARGER_TEXT })),
];

const describeAll = (visits: Visit[], describe: (visit: Visit) => string[]) => visits.flatMap((visit) => describe(visit).map((problem) => `${place(visit.location)}: ${problem}`));

const clippedWords = ({ pieces }: Visit) => pieces.filter(({ clipped }) => clipped).map(({ text, clipped }) => `"${text}" by ${clipped}px`);

const damagedPictures = ({ pictures }: Visit) => pictures.filter(({ hidden, loaded }) => hidden > HIDDEN_TOLERANCE || !loaded).map(({ alt, hidden, loaded }) => `"${alt}" ${loaded ? `by ${hidden}px` : "not loaded"}`);

function expectWholePages(visits: Visit[]) {
  expect.soft(describeAll(visits, ({ blank }) => (blank ? ["blank"] : [])), "blank pages").toEqual([]);
  expect.soft(describeAll(visits, clippedWords), "words cut by the page edge").toEqual([]);
  expect.soft(describeAll(visits, damagedPictures), "pictures cut or missing").toEqual([]);
  expect.soft(describeAll(visits, (visit) => (hasWrongCfis(visit) ? [JSON.stringify(cfiError(visit.truth))] : [])), "CFIs that do not point at the text shown").toEqual([]);
}

function countPieces(pages: Visit[]) {
  const counts = new Map<string, number>();
  for (const { key } of pages.flatMap((page) => page.pieces)) counts.set(key, (counts.get(key) ?? 0) + 1);
  return counts;
}

function expectEveryWordOnce(index: number, pages: Visit[]) {
  const counts = countPieces(pages);
  const wordsShown = (isWrong: (count: number) => boolean) => pages[0].all!.filter(({ key }) => isWrong(counts.get(key) ?? 0)).map(({ text }) => text);
  expect.soft(wordsShown((count) => count === 0), `chapter ${index}: words never shown`).toEqual([]);
  expect.soft(wordsShown((count) => count > 1), `chapter ${index}: words shown twice`).toEqual([]);
}

function expectPageNumbers(index: number, pages: Visit[]) {
  const [{ start, end }] = pages.map((page) => page.location);
  const pagesPerScreen = end.displayed.page - start.displayed.page + 1;
  expect.soft(pages.map((page) => page.location.start.displayed.page), `chapter ${index}: page numbers`).toEqual(pages.map((_, i) => 1 + i * pagesPerScreen));
  expect.soft(pages[pages.length - 1].location.end.displayed.page, `chapter ${index}: ends on its last page`).toBe(start.displayed.total);
}

function expectWholeFixture(book: string, visits: Visit[]) {
  const last = visits[visits.length - 1];
  const linear = fixture(book).chapters.flatMap((chapter, index) => (chapter.linear ? [index] : []));
  expect(last.location?.atEnd, `stopped at ${place(last.location)}`).toBe(true);
  expect.soft([...byChapter(visits).keys()], "chapters in order").toEqual(linear);
  expect.soft(visits.filter((visit) => visit.location.atStart), "pages that say they are the first").toEqual([visits[0]]);
  expect.soft(visits.filter((visit) => visit.location.atEnd), "pages that say they are the last").toEqual([last]);
}

function completeChapters(visits: Visit[]) {
  const chapters = [...byChapter(visits)];
  return visits[visits.length - 1].location.atEnd ? chapters : chapters.slice(0, -1);
}

for (const { book, screen, viewport, setup } of cases) {
  test(`every word once, no blank page, nothing cut: ${bookName(book)}, ${screen}`, async ({ open }) => {
    const reader = await open("ours", book, { viewport, setup });
    const visits = await reader.do<Visit[]>("walk", "next", { content: true, limit: isRealBook(book) ? REAL_BOOK_LIMIT : FIXTURE_LIMIT });
    expectWholePages(visits);
    if (viewport !== SMALL) expect.soft(describeAll(visits, (visit) => visit.splitHeadings), "headings over two pages").toEqual([]);
    if (!isRealBook(book)) expectWholeFixture(book, visits);
    for (const [index, pages] of completeChapters(visits)) {
      expectEveryWordOnce(index, pages);
      expectPageNumbers(index, pages);
    }
  });
}

const placeAndText = (visit: Visit) => `${place(visit.location)} | ${pageText(visit)}`;

for (const [book, viewport] of [["epub2", PHONE], ["epub2", DESKTOP], ["arabic", PHONE], ["vertical", PHONE], ["illustrated", PHONE]] as const) {
  test(`going back shows the same pages in reverse: ${book} ${viewport.width}`, async ({ open }) => {
    const reader = await open("ours", book, { viewport });
    const forward = await reader.do<Visit[]>("walk", "next", { content: true });
    const back = await reader.do<Visit[]>("walk", "prev", { content: true });
    expect(back.map(placeAndText).reverse()).toEqual(forward.map(placeAndText));
  });
}

const textShownAndWritten = async (url: string) => {
  const clean = (body: Element) => body.textContent!.replace(/\s+/g, " ").trim();
  const written = new DOMParser().parseFromString(await (await fetch(url)).text(), "application/xhtml+xml");
  return [clean(T.frames()[0].doc.body), clean(written.querySelector("body")!)];
};

test("the text shown is the text of the file", async ({ open, server }) => {
  const reader = await open("ours", "typography");
  for (const { href } of fixture("typography").chapters) {
    await reader.do("display", href);
    const [shown, written] = await reader.call(textShownAndWritten, `${server.url}/unzipped/typography/OEBPS/${href}`);
    expect.soft(shown, href).toBe(written);
  }
});

/** At full speed the blank time of epub.js can fall between two frames. On a slower processor it is there every time. */
async function slowDown({ page }: Reader) {
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

const CHAPTER_CHANGES = [
  { action: "display", argument: "chapter-04.xhtml", to: 4 },
  { action: "display", argument: "chapter-02.xhtml", to: 2 },
  { action: "prev", to: 1 },
  { action: "next", to: 2 },
  { action: "prev", to: 1, pause: 800 },
  { action: "next", to: 2, pause: 800 },
];

const changeChapter = async ({ action, argument, pause = 0 }: { action: string; argument?: string; pause?: number }) => {
  await T.sleep(pause);
  const { result, blankFrames } = await T.watchBlank(() => T.rendition[action](argument), 100);
  return { to: result?.start?.index, blankFrames };
};

test("the page stays on screen while the next chapter is prepared", async ({ open }) => {
  const reader = await open("ours", "novel", { target: "chapter-01.xhtml" });
  await slowDown(reader);
  for (const change of CHAPTER_CHANGES) {
    expect.soft(await reader.call(changeChapter, change), JSON.stringify(change)).toEqual({ to: change.to, blankFrames: 0 });
  }
});

const REFLOWS = {
  "larger text": 'rendition.themes.fontSize("150%")',
  "smaller text": 'rendition.themes.fontSize("80%")',
  "another theme": 'rendition.themes.register("wide", { "p": { "line-height": "2 !important", "padding": "0 10px" } }); rendition.themes.select("wide")',
  "a narrower window": "rendition.resize(300, 600)",
  "a spread": "rendition.resize(1200, 800)",
};

const isOnPage = (cfi: string) => {
  const [{ doc }] = T.frames();
  const { node, offset } = T.readCfi(cfi, doc);
  const { first, last } = T.truth(T.last());
  const wanted = T.ordinal(doc, node, offset);
  return wanted >= first - 1 && wanted <= last;
};

for (const [name, code] of Object.entries(REFLOWS)) {
  test(`keeps the place: ${name}`, async ({ open }) => {
    const reader = await open("ours", "novel", { target: "chapter-06.xhtml" });
    for (let i = 0; i < 9; i++) await reader.do("next");
    const { start } = await reader.do("last");
    await reader.do("run", code, 400);
    expect(await reader.call(isOnPage, start.cfi)).toBe(true);
  });
}
