import { bookFiles, expect, pack, test, xhtml } from "./page";

declare const E: any, bytes: any, xml: any, state: any;

test("search finds every match once, across inline markup and line breaks", async ({ page }) => {
  const markup = xhtml(`
    <style>p { color: red } /* whale */</style>
    <p>A whale, a WHALE, a wh<i>al</i>e.</p>
    <p>The white
       whale. aaaa. İstanbul whale (1+1).</p>
    <p>so\u00adft</p>`, "<title>whale</title>");
  const result = await page.evaluate((markup) => {
    const section = new E.Section({ cfiBase: "/6/2", properties: [], index: 0 });
    section.document = xml(markup);
    const texts = (query: string, most?: number) => section.search(query, most).map(({ cfi }: any) => new E.EpubCFI(cfi).toRange(section.document).toString());
    return {
      whale: texts("whale"), white: texts("White  whale").map((text: string) => text.replace(/\s+/g, " ")), oneNode: texts("whale", 1).length, overlap: texts("aa"),
      symbols: texts("(1+1)."), soft: texts("soft").length, nothing: [texts(""), texts("  "), texts("zzz")], find: section.find("whale").length,
      excerpt: section.find("(1+1)")[0].excerpt.includes("İstanbul whale (1+1)."),
    };
  }, markup);
  expect(result).toEqual({
    whale: ["whale", "WHALE", "whale", "whale", "whale"], white: ["white whale"], oneNode: 4, overlap: ["aa", "aa"], symbols: ["(1+1)."], soft: 1, nothing: [[], [], []], find: 5, excerpt: true,
  });
});

test("long text gives an excerpt around the match", async ({ page }) => {
  const [first, middle] = await page.evaluate((markup) => {
    const section = new E.Section({ cfiBase: "/6/2", properties: [], index: 0 });
    section.document = xml(markup);
    return section.find("needle").map((match: any) => match.excerpt);
  }, xhtml(`<p>needle ${"x".repeat(200)} needle ${"y".repeat(200)}</p>`));
  expect(first).toBe(`...needle ${"x".repeat(68)}...`);
  expect(middle).toBe(`...${"x".repeat(74)} needle ${"y".repeat(68)}...`);
});

const zip = pack(bookFiles({ "a.xhtml": xhtml("<p>Text &amp; more</p>"), "bare.xhtml": '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>No head</p></body></html>' }));

test("loads once however many ask, and again after unloading", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const section = book.spine.get(0);
    let requests = 0;
    let hooks = 0;
    book.spine.hooks.content.register(() => void hooks++);
    const load = (url: string) => (requests++, book.load(url));
    const [one, two, output] = await Promise.all([section.load(load), section.load(load), section.render(load)]);
    const first = [one === two, one === section.contents, one.ownerDocument === section.document, requests, hooks, output.includes("<p>Text &amp; more</p>")];
    section.unload();
    const cleared = [section.document, section.contents, section.output].every((value) => value === undefined);
    await section.load(load);
    return [...first, cleared, requests, hooks];
  }, zip);
  expect(result).toEqual([true, true, true, 1, 1, true, true, 2, 2]);
});

test("whoever asks while the content hooks run waits for them", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    book.spine.hooks.content.register(async (doc: Document) => {
      await new Promise((resolve) => setTimeout(resolve, 50));
      doc.querySelector("p")!.textContent = "Changed";
    });
    const section = book.spine.get(0);
    const load = book.load.bind(book);
    section.load(load);
    while (!section.contents) await new Promise((resolve) => setTimeout(resolve, 1));
    const locations = book.locations.process(section);
    const output = await section.render(load);
    return [output.includes("Changed"), (await locations)[0]];
  }, zip);
  expect(result).toEqual([true, "epubcfi(/6/2!/4/2,/1:0,/1:7)"]);
});

test("a chapter unloaded while it was loading is not kept", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const section = book.spine.get(0);
    const load = book.load.bind(book);
    const loading = section.load(load);
    section.unload();
    const root = await loading;
    const kept = !!(section.document || section.contents);
    const again = await section.load(load);
    return [root.localName, kept, again !== root, section.contents === again];
  }, zip);
  expect(result).toEqual(["html", false, true, true]);
});

test("adds what the chapter needs to be shown apart from the book", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip), { canonical: (path: string) => `https://example.org/${path}` });
    await book.opened;
    return Promise.all([0, 1].map(async (index) => {
      const section = book.spine.get(index);
      const root = await section.load(book.load.bind(book));
      const head = root.firstElementChild;
      return [head.localName, head.firstElementChild.outerHTML, head.querySelector("link").getAttribute("href"), head.querySelector("meta").getAttribute("content"), section.cfiFromElement(root.querySelector("p"))];
    }));
  }, zip);
  const base = (name: string) => `<base xmlns="http://www.w3.org/1999/xhtml" href="http://epub.test/OPS/${name}" />`.replace(" />", "/>");
  expect(result.map(([, html]) => (html as string).replace(/\s*\/?>.*$/, "/>"))).toEqual([base("a.xhtml"), base("bare.xhtml")]);
  expect(result.map(([name, , ...rest]) => [name, ...rest])).toEqual([
    ["head", "https://example.org/a.xhtml", "c0", "epubcfi(/6/2!/4/2)"],
    ["head", "https://example.org/bare.xhtml", "c1", "epubcfi(/6/4!/4/2)"],
  ]);
});

test("serialize hooks change what is shown, before the assets are replaced", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    book.resources.substitute = async (output: string, url: string) => output.replace("[image]", `[${url}]`);
    book.spine.hooks.serialize.register((output: string, section: any) => { section.output = output.replace("Text", "Changed"); });
    book.spine.hooks.serialize.register(async (_: string, section: any) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      section.output = section.output.replace("more", "[image]");
    });
    const output = await book.spine.get(0).render(book.load.bind(book));
    return [output.includes("Changed &amp; [/OPS/a.xhtml]"), book.spine.get(0).output === output];
  }, zip);
  expect(result).toEqual([true, true]);
});

test("a chapter that cannot be read rejects and can be tried again", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const section = book.spine.get(0);
    const failing = () => Promise.reject(new Error("offline"));
    const states = [await state(section.render(failing)), await state(section.load(failing)), await state(section.load(async () => ""))];
    return [...states, await state(section.load(book.load.bind(book)))];
  }, zip);
  expect(result.slice(0, 2)).toEqual(["rejected", "rejected"]);
  expect(result[3]).toBe("resolved");
});

test("layout of a chapter", async ({ page }) => {
  const settings = await page.evaluate(() =>
    new E.Section({ properties: ["rendition:layout-pre-paginated", "rendition:spread-none", "scripted"] }).reconcileLayoutSettings({ layout: "reflowable", spread: "auto", orientation: "auto", flow: "x" }));
  expect(settings).toEqual({ layout: "pre-paginated", spread: "none", orientation: "auto" });
});
