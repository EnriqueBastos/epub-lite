import { fixture } from "../fixtures.mjs";
import { bookFiles, expect, pack, test, xhtml } from "./page";

declare const E: any, ePub: any, bytes: any, state: any;

const novel = fixture("novel").bytes.toString("base64");

test("the same locations as epub.js, and the same places from them", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const [mine, theirs] = [new E.Book(bytes(zip)), new ePub.Book(bytes(zip))];
    await Promise.all([mine.ready, theirs.ready]);
    theirs.locations.pause = 1;
    const out = [];
    for (const chars of [undefined, 400, 1600]) {
      theirs.locations._locations = [];
      const [a, b] = [await mine.locations.generate(chars), await theirs.locations.generate(chars)];
      const cfis = b.flatMap((cfi: string, i: number) => {
        if (i % 7) return [];
        const parsed = new ePub.CFI(cfi);
        parsed.collapse(i % 2 === 0);
        return [cfi, parsed.toString()];
      });
      const values = ({ locations }: any) => [
        cfis.map((cfi: string) => [locations.locationFromCfi(cfi), locations.percentageFromCfi(cfi)]),
        [0, 0.001, 0.25, 0.5, 0.999, 1].map((percentage) => locations.cfiFromPercentage(percentage)),
        [0, 3, "4", 1e6, -1].map((index) => locations.cfiFromLocation(index)), locations.total, locations.length(), locations.save(),
      ];
      out.push([a.length > 10, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(values(mine)) === JSON.stringify(values(theirs))]);
    }
    return out;
  }, novel);
  expect(result).toEqual(Array(3).fill([true, true, true]));
});

test("saved locations, the current one and its event", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.ready;
    const { locations } = book;
    const events: number[] = [];
    locations.on("changed", ({ percentage }: any) => events.push(percentage));
    const before = [locations.percentageFromCfi("epubcfi(/6/4!/4/2)"), locations.locationFromCfi("epubcfi(/6/4!/4/2)"), locations.cfiFromPercentage(1)];
    locations.load(JSON.stringify(["epubcfi(/6/2!/4,/2/1:0,/4/1:9)", "epubcfi(/6/4!/4,/2/1:0,/4/1:9)", "epubcfi(/6/6!/4,/2/1:0,/4/1:9)"]));
    locations.currentLocation = "epubcfi(/6/4!/4/2/1:0)";
    const current = locations.currentLocation;
    locations.currentLocation = 2;
    return [before, current, locations.currentLocation, events, locations.cfiFromPercentage(1), JSON.parse(locations.save()).length];
  }, novel);
  expect(result).toEqual([[null, -1, -1], 1, 2, [0.5, 1], "epubcfi(/6/6!/4/4/1:9)", 3]);
});

test("leaves the book as it was, and the page free", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.ready;
    const shown = book.spine.get(1);
    await shown.load(book.load.bind(book));
    let longest = 0;
    let last = performance.now();
    const timer = setInterval(() => {
      longest = Math.max(longest, performance.now() - last);
      last = performance.now();
    });
    await book.locations.generate(150);
    clearInterval(timer);
    return [!!shown.document, !!book.spine.get(2).document, longest < 150];
  }, novel);
  expect(result).toEqual([true, false, true]);
});

test("a chapter that is missing is left out, and destroying stops the work", async ({ page }) => {
  const files = bookFiles({ "a.xhtml": xhtml("<p>Some text</p>"), "b.xhtml": "", "c.xhtml": xhtml("<p>Other text</p>") });
  delete files["OPS/b.xhtml"];
  const result = await page.evaluate(async ([zip, novel]) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const cfis = await book.locations.generate(5);
    const other = new E.Book(bytes(novel));
    await other.opened;
    const generating = other.locations.generate(100);
    other.destroy();
    return [cfis.map((cfi: string) => cfi.slice(8, 12)), await state(generating)];
  }, [pack(files), novel] as const);
  expect(result).toEqual([["/6/2", "/6/2", "/6/6", "/6/6"], "pending"]);
});

test("places every so many words", async ({ page }) => {
  const words = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const from = book.spine.get(2).cfiBase;
    const some = await book.locations.generateFromWords(`epubcfi(${from}!/4/2/2)`, 50, 5);
    const all = await book.locations.generateFromWords(undefined, 500);
    return [some.length, some.every(({ cfi }: any) => new E.EpubCFI(cfi).spinePos >= 2), all.length > 10, new E.EpubCFI(all[0].cfi).spinePos];
  }, novel);
  expect(words.slice(0, 3)).toEqual([5, true, true]);
});

test("places from an image on do not go back to what is before it", async ({ page }) => {
  const image = '<p><img src="i.png" alt=""/></p>';
  const files = bookFiles({ "a.xhtml": xhtml(`<p>One two three</p>${image}<p>Four five six</p>`), "b.xhtml": xhtml(`<p>Seven eight nine</p>${image}`) });
  const places = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const from = async (cfi: string) => (await book.locations.generateFromWords(cfi, 2)).map((place: any) => place.cfi);
    return [await from("epubcfi(/6/2!/4/2/1:4)"), await from("epubcfi(/6/2!/4/4/2)"), await from("epubcfi(/6/4!/4/4/2)")];
  }, pack(files));
  const [first, second, third] = ["epubcfi(/6/2!/4/2/1)", "epubcfi(/6/2!/4/6/1)", "epubcfi(/6/4!/4/2/1)"];
  expect(places).toEqual([[first, second, third, third], [second, third], []]);
});
