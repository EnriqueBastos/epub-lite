import { readFileSync } from "node:fs";
import { fixture, fixtureNames } from "../fixtures.mjs";
import { expect, test } from "../helpers/harness";

/** Books whose text the original loses or never finishes loading. */
const DAMAGED = ["malformed", "missing"];

function coverSize(name: string) {
  const { files } = fixture(name);
  const path = Object.keys(files).find((file) => file.endsWith("images/cover.png"));
  return path ? files[path].length : null;
}

const withoutText = (sections: any[]) => sections.map(({ text, ...section }) => section);

for (const name of fixtureNames) {
  test(`says the same about itself: ${name}`, async ({ both }) => {
    const { original, ours } = await both(name);
    const [theirs, mine] = await Promise.all([original.do<any>("model"), ours.do<any>("model")]);
    expect.soft(mine.metadata, "metadata").toMatchObject(theirs.metadata);
    for (const part of ["manifest", "toc", "landmarks", "pageList", "pages", "ends"]) expect.soft(mine[part], part).toEqual(theirs[part]);
    expect.soft(withoutText(mine.sections), "spine").toEqual(withoutText(theirs.sections));
    expect.soft(mine.cover, "bytes of the cover").toBe(coverSize(name));
    if (!DAMAGED.includes(name)) expect.soft(mine.sections.map((section: any) => section.text), "text").toEqual(theirs.sections.map((section: any) => section.text));
  });
}

/** Matches in the body, which is all a reader can see, and how many there are in the text as it is read. */
const searchChapter = async ([index, query]: [number, string]) => {
  const flat = (text: string) => text.toLowerCase().replace(/\s+/g, " ");
  const inBody = (hits: { cfi: string }[]) => hits.map((hit) => hit.cfi).filter((cfi) => cfi.includes("!/4/"));
  const section = T.book.spine.get(index);
  const { ownerDocument: doc } = await section.load(T.book.load.bind(T.book));
  const found = inBody(section.find(query));
  return {
    found,
    searched: inBody(section.search(query)),
    wrong: found.filter((cfi) => flat(new ePub.CFI(cfi).toRange(doc).toString()) !== flat(query)),
    occurrences: flat(doc.querySelector("body").textContent).split(flat(query)).length - 1,
  };
};

for (const query of ["lantern", "THE", "old bridge", "no such words"]) {
  test(`finds "${query}"`, async ({ both }) => {
    const { original, ours } = await both("novel");
    for (const index of [1, 4, 6]) {
      const [theirs, mine] = [await original.call(searchChapter, [index, query]), await ours.call(searchChapter, [index, query])];
      expect.soft(mine.wrong, "matches that are not the query").toEqual([]);
      expect.soft(mine.found.length, "find() finds every occurrence").toBe(mine.occurrences);
      expect.soft(mine.found, "find() finds what the original finds").toEqual(expect.arrayContaining(theirs.found));
      expect.soft(mine.searched, "search() finds what the original finds").toEqual(expect.arrayContaining(theirs.searched));
    }
  });
}

const lookUp = () => {
  const { navigation, spine } = T.book;
  const hrefInToc = (target: string) => { const found = navigation.get(target); return found && !Array.isArray(found) ? found.href : null; };
  return {
    toc: ["chapter-02.xhtml", "chapter-02.xhtml#s1", "chapter-01.xhtml#top", "nothing.xhtml"].map(hrefInToc),
    spine: [undefined, 0, 5, "5", "chapter-04.xhtml", "chapter-04.xhtml#s1", "#ch2", `epubcfi(${spine.get(3).cfiBase}!/4/2)`, 99, "nothing.xhtml"].map((target) => spine.get(target)?.href ?? null),
    resolved: ["a.xhtml", "../a.xhtml", "/a.xhtml", "https://example.org/a"].map((path) => T.book.resolve(path)),
    canonical: T.book.canonical("chapter-01.xhtml"),
    length: spine.length,
  };
};

test("navigation and spine look things up the same way", async ({ both }) => {
  const { original, ours } = await both("novel");
  expect(await ours.call(lookUp)).toEqual(await original.call(lookUp));
});

const DECLARED_CLASSES = ["annotations", "archive", "book", "contents", "epubcfi", "layout", "locations", "navigation", "packaging", "pagelist", "rendition", "resources", "section", "spine", "themes"];

/** What the declarations of epub.js offer to applications: every method that they do not mark as private. */
function declaredMethods(file: string) {
  const source = readFileSync(new URL(`../../node_modules/epubjs/types/${file}.d.ts`, import.meta.url), "utf8");
  const body = source.slice(source.search(/export default class|export interface Archive|class \w+ \{/));
  const names = [...body.matchAll(/^\s{2,4}(?!private|static|constructor)(\w+)\??\(/gm)].map((match) => match[1]);
  return [...new Set(names)];
}

const absentMethods = (declared: Record<string, string[]>) => {
  const { book, rendition } = T;
  const { archive, locations, navigation, packaging, pageList: pagelist, resources, spine } = book;
  const { annotations, themes, _layout: layout } = rendition;
  const objects: Record<string, any> = { annotations, archive, book, contents: rendition.getContents()[0], epubcfi: new ePub.CFI(), layout, locations, navigation, packaging, pagelist, rendition, resources, section: spine.get(1), spine, themes };
  return Object.entries(declared).flatMap(([name, methods]) => methods.filter((method) => typeof objects[name]?.[method] !== "function").map((method) => `${name}.${method}`));
};

test("every declared method of epub.js exists", async ({ both }) => {
  const { original, ours } = await both("novel", { target: "chapter-02.xhtml" });
  const declared = Object.fromEntries(DECLARED_CLASSES.map((file) => [file, declaredMethods(file)]));
  expect(Object.values(declared).flat().length).toBeGreaterThan(150);
  const declaredInVain = await original.call(absentMethods, declared);
  const absent = await ours.call(absentMethods, declared);
  expect(absent.filter((method) => !declaredInVain.includes(method))).toEqual([]);
});

test("the globals of epub.js exist", async ({ both }) => {
  const { original, ours } = await both("epub2");
  const globals = () => Object.getOwnPropertyNames(ePub).filter((name) => !["length", "name", "prototype", "arguments", "caller"].includes(name));
  expect(await ours.call(globals)).toEqual(expect.arrayContaining(await original.call(globals)));
});
