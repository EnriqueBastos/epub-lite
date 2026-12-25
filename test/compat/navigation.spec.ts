import { cfiError, expect, place, test, type Location, type Reader, type Truth, type Visit } from "../helpers/harness";

const isTargetOnPage = (target: string) => {
  const [{ doc }] = T.frames();
  const point = target.startsWith("epubcfi") ? T.readCfi(target, doc) : { node: doc.getElementById(target.split("#")[1]), offset: 0 };
  if (!point?.node) return false;
  const { first, last } = T.truth(T.last());
  const wanted = T.ordinal(doc, point.node, point.offset);
  return wanted >= first && wanted <= last;
};

const startError = async (reader: Reader) => {
  const truth = await reader.call(() => T.truth(T.last())) as Truth;
  return truth.text ? cfiError(truth).start : 0;
};

const FIXED_TARGETS = ["chapter-04.xhtml", "chapter-06.xhtml#s2", "chapter-02.xhtml#top", 7, "notes.xhtml", "chapter-03.xhtml#no-such-id", "cover.xhtml"];

test("shows any kind of target", async ({ both }) => {
  const { original, ours } = await both("novel");
  const cfi = await original.do<string>("cfiAt", 6, 0.6);
  const cfiOfElement = cfi.replace(/!.*/, "!/4/2)");
  for (const target of [...FIXED_TARGETS, cfi, cfiOfElement]) {
    const [theirs, mine] = [await original.do("display", target), await ours.do("display", target)];
    // The original can land a page early when the target is the first text of a page
    if (place(mine) !== place(theirs)) expect.soft(await ours.call(isTargetOnPage, String(target)), `${target}: ${place(mine)} instead of ${place(theirs)}`).toBe(true);
    else if (mine.start.cfi !== theirs.start.cfi) expect.soft(await startError(ours), `${target}: ${mine.start.cfi} instead of ${theirs.start.cfi}`).toBe(0);
  }
});

const isElementOnPage = (id: string) => {
  const element = T.frames()[0].doc.getElementById(id);
  return T.pieces().some((piece: { node: Node }) => element.contains(piece.node));
};

for (const [book, href] of [["novel", "chapter-06.xhtml#s1"], ["novel", "chapter-06.xhtml#s2"], ["typography", "headings.xhtml#h17"], ["typography", "notes.xhtml#note11"], ["typography", "headings.xhtml#broken"]]) {
  test(`a fragment shows its element: ${href}`, async ({ open }) => {
    const reader = await open("ours", book);
    await reader.do("display", href);
    expect(await reader.call(isElementOnPage, href.split("#")[1])).toBe(true);
  });
}

test("an unknown target rejects and does not block what follows", async ({ both }) => {
  for (const reader of Object.values(await both("epub2"))) {
    expect.soft(await reader.do("display", "nowhere.xhtml"), reader.lib).toMatchObject({ error: "No Section Found" });
    expect.soft((await reader.do("display", "text/part3.html"))?.start?.index, reader.lib).toBe(2);
  }
});

const describeLocations = async (size?: number) => {
  const { locations } = T.book;
  const list = [...await locations.generate(size)];
  const saved = locations.save();
  return {
    list,
    total: locations.total,
    length: locations.length(),
    fromCfi: list.map((cfi) => locations.locationFromCfi(cfi)),
    percentage: locations.percentageFromCfi(list[list.length >> 1]),
    fromPercentage: [0, 0.1, 0.5, 0.999, 1].map((value) => locations.cfiFromPercentage(value)),
    fromLocation: [0, 3, list.length, -1].map((value) => locations.cfiFromLocation(value)),
    saved: JSON.parse(saved),
    reloaded: locations.load(saved).length,
  };
};

for (const [book, size] of [["novel", 1600], ["typography", 300], ["cjk", 150], ["epub2", undefined]] as const) {
  test(`locations: ${book}, ${size ?? "default"} characters`, async ({ both }) => {
    const { original, ours } = await both(book);
    const theirs = await original.call(describeLocations, size as number);
    const mine = await ours.call(describeLocations, size as number);
    expect(theirs.list.length).toBeGreaterThan(5);
    expect(mine).toEqual(theirs);
    for (const percentage of [0.5, 0.25, 0.99]) await expectSamePercentage({ original, ours }, percentage, theirs.total);
  });
}

/** In text without spaces the original reports a place before its page. Ours may be nearer, or in the next location. */
async function expectSamePercentage({ original, ours }: { original: Reader; ours: Reader }, percentage: number, total: number) {
  const [theirs, mine] = [await original.do("display", percentage), await ours.do("display", percentage)];
  const distance = ({ start }: Location) => Math.abs(start.percentage! - percentage);
  const oneLocation = 1.01 / total;
  expect.soft([mine.start.index, mine.start.displayed.page], `page at ${percentage}`).toEqual([theirs.start.index, theirs.start.displayed.page]);
  expect.soft(distance(mine), `percentage at ${percentage}`).toBeLessThanOrEqual(distance(theirs) + oneLocation);
}

test("locations by words", async ({ both }) => {
  const { original, ours } = await both("epub2");
  const generate = async () => {
    const { locations, spine } = T.book;
    return [await locations.generateFromWords(undefined, 200), await locations.generateFromWords(`epubcfi(${spine.get(2).cfiBase}!/4/6/1:0)`, 100, 6)];
  };
  expect(await ours.call(generate)).toEqual(await original.call(generate));
});

/** The DOM changes that `currentLocation` makes, once the neighbouring chapters are prepared and nothing else moves. */
const askForLocation = async () => {
  await T.sleep(1500);
  const changes: string[] = [];
  const observer = new MutationObserver((records) => changes.push(...records.map(({ type, attributeName }) => `${type} ${attributeName}`)));
  for (const root of [document, ...T.frames().map(({ doc }: { doc: Document }) => doc)]) observer.observe(root, { attributes: true, childList: true, subtree: true, characterData: true });
  const current = T.plain(await T.rendition.currentLocation());
  await T.frame();
  return { current, changes };
};

for (const book of ["novel", "arabic", "vertical"]) {
  test(`currentLocation() is the last relocated location, and touches nothing: ${book}`, async ({ open }) => {
    const reader = await open("ours", book);
    await reader.do("display", 2);
    await reader.do("next");
    expect(await reader.call(askForLocation)).toEqual({ current: await reader.do("last"), changes: [] });
  });
}

const readRanges = async () => {
  const [{ doc }] = T.frames();
  const section = T.book.spine.get(6);
  return Promise.all([3, 10, 17, 24, 31, 38, 45, 52, 59].map(async (paragraph) => {
    const element = doc.querySelectorAll("p")[paragraph];
    const last = T.texts(doc).filter((node: Text) => element.contains(node)).pop();
    const range = T.paragraphRange(paragraph, 4, 0);
    range.setEnd(last, last.length - 3);
    const cfi = section.cfiFromRange(range);
    return { cfi, shown: T.rendition.getRange(cfi)?.toString(), loaded: (await T.book.getRange(cfi))?.toString() };
  }));
};

test("rendition.getRange and book.getRange give the same text", async ({ both }) => {
  const { original, ours } = await both("novel", { target: "chapter-06.xhtml" });
  const theirs = await original.call(readRanges);
  expect(theirs[0].shown.length).toBeGreaterThan(20);
  expect(await ours.call(readRanges)).toEqual(theirs);
});

const placeAndCfi = (location: Location) => `${place(location)} ${location?.start?.cfi}`;

for (const book of ["novel", "arabic", "vertical", "cjk", "typography"]) {
  test(`going to the CFI of a page shows that page: ${book}`, async ({ open }) => {
    const reader = await open("ours", book);
    const visits = await reader.do<Visit[]>("walk", "next", { limit: 24 });
    for (const { location } of visits.filter(({ truth }) => truth.text).reverse()) {
      expect.soft(placeAndCfi(await reader.do("display", location.start.cfi))).toBe(placeAndCfi(location));
    }
  });
}

const followNoteLink = () => T.act(() => {
  T.frames()[0].doc.querySelector('a[href="#note9"]').click();
  return T.sleep(300);
});

test("links inside the book are followed", async ({ both }) => {
  const { original, ours } = await both("typography", { target: "notes.xhtml" });
  const theirs = await original.call(followNoteLink) as Location;
  expect(theirs.start.index).toBe(2);
  expect(theirs.start.displayed.page).toBeGreaterThan(1);
  expect(place(await ours.call(followNoteLink) as Location)).toBe(place(theirs));
});
