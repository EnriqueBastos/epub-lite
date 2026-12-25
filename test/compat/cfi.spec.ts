import { expect, test, type Reader, type Visit } from "../helpers/harness";

const CHAPTERS = [0, 2, 3, 4, 5];

/** The CFIs a library gives to ranges and elements all over a chapter, and whether each range can be read back. */
const describeRanges = async (index: number) => {
  const section = T.book.spine.get(index);
  const { ownerDocument: doc } = await section.load(T.book.load.bind(T.book));
  const nodes = T.texts(doc);
  return Array.from({ length: 60 }, (_, i) => {
    const first = (i * 37) % nodes.length;
    const from = nodes[first];
    const to = nodes[Math.min(nodes.length - 1, first + (i % 4))];
    const range = doc.createRange();
    range.setStart(from, (i * 13) % from.length);
    range.setEnd(to, from === to ? to.length : (i * 7) % to.length);
    const cfi = section.cfiFromRange(range);
    const isReadBack = new ePub.CFI(cfi).toRange(doc).toString() === range.toString();
    range.collapse(true);
    return { cfis: [cfi, section.cfiFromElement(from.parentElement), section.cfiFromRange(range)], isReadBack };
  });
};

const analyze = (cfis: string[]) => {
  const parser = new ePub.CFI();
  const collapsed = new ePub.CFI(cfis[0]);
  collapsed.collapse(true);
  return {
    order: cfis.slice(1).map((cfi, i) => parser.compare(cfis[i], cfi)),
    parsed: cfis.map((cfi) => new ePub.CFI(cfi)).map((cfi) => [cfi.spinePos, cfi.range, cfi.toString()]),
    collapsed: collapsed.toString(),
  };
};

for (const index of CHAPTERS) {
  test(`ranges and elements get the same CFIs, which parse and compare the same: chapter ${index}`, async ({ both }) => {
    const { original, ours } = await both("typography");
    const [theirs, mine] = [await original.call(describeRanges, index), await ours.call(describeRanges, index)];
    const cfis = theirs.flatMap((range) => range.cfis);
    expect(mine.flatMap((range) => range.cfis)).toEqual(cfis);
    expect(mine.filter((range) => !range.isReadBack)).toEqual([]);
    expect(await ours.call(analyze, cfis)).toEqual(await original.call(analyze, cfis));
  });
}

test("the same strings count as CFIs", async ({ both }) => {
  const { original, ours } = await both("epub2");
  const check = () => ["epubcfi(/6/4!/4/2)", "epubcfi(/6/4", "chapter.xhtml", "", null, 4].map((text) => new ePub.CFI().isCfiString(text));
  expect(await ours.call(check)).toEqual(await original.call(check));
});

const MARKED = 'Before <span class="hl">marked</span> after <em>and <span class="hl">more</span></em> end';

/** CFIs of the characters 1 to 3 of every word of a paragraph, whatever the nodes they are in. */
const cfisOfWords = ([html, ignored]: string[]) => {
  const doc = new DOMParser().parseFromString(`<html xmlns="http://www.w3.org/1999/xhtml"><body><p id="p">${html}</p></body></html>`, "application/xhtml+xml");
  const words = T.texts(doc).flatMap((node: Text) => [...node.data.matchAll(/\w{3,}/g)].map((match) => ({ node, at: match.index! })));
  return words.map(({ node, at }: { node: Text; at: number }) => {
    const range = doc.createRange();
    range.setStart(node, at + 1);
    range.setEnd(node, at + 3);
    const cfi = new ePub.CFI(range, "/6/2", ignored).toString();
    return { cfi, text: range.toString(), readBack: new ePub.CFI(cfi).toRange(doc, ignored)?.toString() };
  });
};

test("a CFI made around ignored elements is the CFI of the same text without them", async ({ open }) => {
  const reader = await open("ours", "epub2");
  const marked = await reader.call(cfisOfWords, [MARKED, "hl"]);
  const plain = await reader.call(cfisOfWords, [MARKED.replace(/<\/?span[^>]*>/g, ""), ""]);
  expect(marked).toHaveLength(6);
  expect(marked.map(({ cfi }) => cfi)).toEqual(plain.map(({ cfi }) => cfi));
  expect(marked.filter(({ text, readBack }) => readBack !== text)).toEqual([]);
});

const cfisOfPages = async (reader: Reader) => {
  const visits = await reader.do<Visit[]>("walk", "next", { limit: 25 });
  return visits.flatMap(({ location }) => [location.start.cfi, location.end.cfi]);
};

const readWithLibrary = (cfis: string[]) => Promise.all(cfis.map((cfi) => T.around(cfi)));

const readWithoutLibrary = (cfis: string[]) => Promise.all(cfis.map((cfi) => T.aroundUnaided(cfi)));

for (const book of ["novel", "arabic", "epub2", "names"]) {
  test(`the CFIs of either library lead to their text in ours: ${book}`, async ({ both }) => {
    const { original, ours } = await both(book);
    const cfis = [...await cfisOfPages(original), ...await cfisOfPages(ours)];
    const expected = await ours.call(readWithoutLibrary, cfis);
    expect(expected.filter(Boolean)).toHaveLength(cfis.length);
    expect(await ours.call(readWithLibrary, cfis)).toEqual(expected);
  });
}

/** What makes the reader of the tests a fair judge: it finds the text that the original made each CFI for. */
const misreadCfis = async (index: number) => {
  const section = T.book.spine.get(index);
  const { ownerDocument: doc } = await section.load(T.book.load.bind(T.book));
  return T.texts(doc).filter((node: Text) => {
    const range = doc.createRange();
    range.setStart(node, node.length >> 1);
    range.setEnd(node, node.length);
    const point = T.readCfi(section.cfiFromRange(range), doc);
    return point?.node !== node || point.offset !== node.length >> 1;
  }).length;
};

test("the tests read the CFIs that the original writes", async ({ open }) => {
  const original = await open("original", "typography");
  for (const index of CHAPTERS) expect(await original.call(misreadCfis, index)).toBe(0);
});
