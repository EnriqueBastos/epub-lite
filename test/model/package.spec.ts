import { bookFiles, expect, opf, pack, test, xhtml } from "./page";

declare const E: any, bytes: any, xml: any;

test("metadata that is missing, repeated or untidy", async ({ page }) => {
  const result = await page.evaluate(([full, empty]) => [full, empty].map((text) => {
    const { metadata, uniqueIdentifier, coverPath, navPath, ncxPath } = new E.Packaging(xml(text, "text/xml"));
    return { ...metadata, uniqueIdentifier, coverPath, navPath, ncxPath };
  }), [
    opf({
      attributes: 'unique-identifier="uid"',
      metadata: `<dc:title>
          A <![CDATA[& B]]>
        </dc:title><dc:title>Other</dc:title><dc:creator>One</dc:creator><dc:creator> Two </dc:creator><dc:identifier>isbn</dc:identifier><dc:identifier id="uid"> urn:x </dc:identifier><dc:language/>
        <meta property="rendition:layout">pre-paginated</meta><meta property="rendition:spread">none</meta><meta property="rendition:flow">paginated</meta><meta property="dcterms:modified">2024</meta><meta name="cover" content="img"/>`,
      manifest: '<item id="img" href="cover.png" media-type="image/png"/><item id="toc" href="toc.xml" media-type="text/xml"/><item id="n" href="nav.xhtml" properties=" scripted  nav "/>',
      spineAttributes: 'toc="toc" page-progression-direction="rtl"',
    }),
    opf({}),
  ]);
  const blank = { title: "", creator: "", creators: [], description: "", pubdate: "", publisher: "", identifier: "", language: "", rights: "", modified_date: "", layout: "", orientation: "", flow: "", viewport: "", media_active_class: "", spread: "", direction: null };
  expect(result).toEqual([
    { ...blank, title: "A & B", creator: "One", creators: ["One", "Two"], identifier: "isbn", modified_date: "2024", layout: "pre-paginated", flow: "paginated", spread: "none", direction: "rtl", uniqueIdentifier: "urn:x", coverPath: "cover.png", navPath: "nav.xhtml", ncxPath: "toc.xml" },
    { ...blank, uniqueIdentifier: "", coverPath: "", navPath: "", ncxPath: "" },
  ]);
});

test("a package written with a prefix", async ({ page }) => {
  const packaging = await page.evaluate((text) => {
    const { spine, manifest, spineNodeIndex, metadata } = new E.Packaging(xml(text, "text/xml"));
    return [spine.length, manifest.a.href, spineNodeIndex, metadata.title];
  }, `<o:package xmlns:o="http://www.idpf.org/2007/opf"><o:metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>T</dc:title></o:metadata><o:manifest><o:item id="a" href="a.html"/></o:manifest><o:guide/><o:spine><o:itemref idref="a"/></o:spine></o:package>`);
  expect(packaging).toEqual([1, "a.html", 3, "T"]);
});

const NAV = xhtml(`<nav epub:type="toc"><h1>Contents</h1><ol>
  <li id="one"><a href="a.xhtml">
     Chapter
     <em>One</em></a></li>
  <li><span>Part</span><ol><li><a href="b.xhtml#x">Two</a><ol><li><a href="b.xhtml#y">Deep</a></li></ol></li></ol></li>
  <li><p><a href="c.xhtml">Wrapped</a></p></li>
</ol></nav>
<nav epub:type="landmarks" hidden=""><ol><li><span>No link</span></li><li><a epub:type="bodymatter" href="a.xhtml">Start</a></li></ol></nav>
<nav epub:type="page-list"><ol><li><a href="a.xhtml#p1">i</a></li><li><a href="a.xhtml#p2">1</a></li><li><a href="b.xhtml#p3">5</a></li></ol></nav>`);

test("table of contents, landmarks and pages of EPUB 3", async ({ page }) => {
  const result = await page.evaluate((markup) => {
    const doc = xml(markup);
    const navigation = new E.Navigation(doc);
    const pages = new E.PageList(doc);
    return {
      toc: navigation.toc, length: navigation.length, get: ["#one", "b.xhtml#y", "none"].map((target) => navigation.get(target)?.label), all: navigation.get().length,
      landmarks: navigation.landmarks, landmark: navigation.landmark("bodymatter").href,
      pages: [pages.pages.map(String), pages.firstPage, pages.lastPage, pages.totalPages, pages.percentageFromPage(3), pages.pageFromPercentage(0.5), pages.cfiFromPage(1), pages.pageFromCfi("epubcfi(/6/2!/4/2)")],
    };
  }, NAV);
  const item = (href: string, label: string, subitems: unknown[] = [], rest = {}) => ({ id: href, href, label, subitems, ...rest });
  expect(result).toEqual({
    toc: [
      item("a.xhtml", "Chapter One", [], { id: "one" }),
      item("", "Part", [item("b.xhtml#x", "Two", [item("b.xhtml#y", "Deep", [], { parent: "b.xhtml#x" })], { parent: "" })]),
      item("c.xhtml", "Wrapped"),
    ],
    length: 5, get: ["Chapter One", "Deep", undefined], all: 3, landmarks: [{ href: "a.xhtml", label: "Start", type: "bodymatter" }], landmark: "a.xhtml",
    pages: [["NaN", "1", "5"], 1, 5, 4, 0.5, 2, -1, -1],
  });
});

test("an ncx without ids keeps its levels", async ({ page }) => {
  const point = (label: string, src: string, inside = "") => `<navPoint><navLabel><text> ${label} </text></navLabel><content src="${src}"/>${inside}</navPoint>`;
  const result = await page.evaluate((text) => {
    const doc = xml(text, "text/xml");
    return [new E.Navigation(doc).toc, new E.PageList(doc).pageList];
  }, `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap>${point("One", "a.html", point("In", "a.html#in"))}${point("Two", "b.html")}</navMap><pageList><pageTarget><navLabel><text>7</text></navLabel><content src="a.html#p7"/></pageTarget></pageList></ncx>`);
  expect(result).toEqual([
    [{ id: "a.html", href: "a.html", label: "One", subitems: [{ id: "a.html#in", href: "a.html#in", label: "In", subitems: [], parent: "a.html" }] }, { id: "b.html", href: "b.html", label: "Two", subitems: [] }],
    [{ href: "a.html#p7", page: 7 }],
  ]);
});

test("pages with CFIs", async ({ page }) => {
  const result = await page.evaluate((markup) => {
    const pages = new E.PageList(xml(markup));
    const at = (cfi: string) => pages.pageFromCfi(`epubcfi(${cfi})`);
    return [pages.pageList[1], pages.cfiFromPage("2"), at("/6/2!/4/2"), at("/6/4!/4/4/1:0"), at("/6/4!/4/4/1:9"), at("/6/8!/4"), pages.percentageFromCfi("epubcfi(/6/8!/4)")];
  }, xhtml(`<nav epub:type="page-list"><ol>${["/6/2!/4/10", "/6/4!/4/4/1:0", "/6/4!/4/4/1:12"].map((cfi, i) => `<li><a href="package.opf#epubcfi(${cfi})">${i + 1}</a></li>`).join("")}</ol></nav>`));
  expect(result).toEqual([
    { cfi: "epubcfi(/6/4!/4/4/1:0)", href: "package.opf#epubcfi(/6/4!/4/4/1:0)", packageUrl: "package.opf", page: 2 }, "epubcfi(/6/4!/4/4/1:0)", 1, 2, 2, 3, 1,
  ]);
});

const chapters = { "text/a.xhtml": xhtml("<p>A</p>"), "text/b.xhtml": xhtml("<p>B</p>") };
const withNavigation = (files: Record<string, string>) => bookFiles(chapters, {
  "OPS/package.opf": opf({
    manifest: `<item id="a" href="text/a.xhtml"/><item id="b" href="text/b.xhtml"/><item id="nav" href="nav/toc.xhtml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>`,
    spine: '<itemref idref="a"/><itemref idref="b"/>',
  }),
  ...files,
});
const ncx = '<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/"><navMap><navPoint id="n"><navLabel><text>From ncx</text></navLabel><content src="text/b.xhtml"/></navPoint></navMap></ncx>';

test("links of a navigation in another directory lead to the chapters", async ({ page }) => {
  const nav = xhtml('<nav epub:type="toc"><ol><li><a href="../text/b.xhtml#part/1">B</a></li><li><a href="https://example.org/">Out</a></li><li><a href="#here">Here</a></li></ol></nav>');
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    const { toc } = await book.loaded.navigation;
    return [toc.map((item: any) => item.href), book.spine.get(toc[0].href).index];
  }, pack(withNavigation({ "OPS/nav/toc.xhtml": nav })));
  expect(result).toEqual([["text/b.xhtml#part/1", "https://example.org/", "nav/toc.xhtml#here"], 1]);
});

test("a navigation that is missing or empty is no obstacle", async ({ page }) => {
  const books = [withNavigation({ "OPS/toc.ncx": ncx }), withNavigation({ "OPS/toc.ncx": ncx, "OPS/nav/toc.xhtml": xhtml('<nav epub:type="toc"/>') }), withNavigation({})].map(pack);
  const result = await page.evaluate((books) => Promise.all(books.map(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.ready;
    return book.navigation.toc.map((item: any) => item.label).join();
  })), books);
  expect(result).toEqual(["From ncx", "From ncx", ""]);
});

test("a nav without contents gives its landmarks and pages, and the ncx the contents", async ({ page }) => {
  const nav = xhtml(`<nav epub:type="landmarks"><ol><li><a epub:type="cover" href="../text/a.xhtml">Cover</a></li></ol></nav>
    <nav epub:type="page-list"><ol><li><a href="../text/b.xhtml#p">9</a></li></ol></nav>`);
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.ready;
    return [book.navigation.toc[0].label, book.navigation.landmark("cover").href, (await book.loaded.pageList).pageList];
  }, pack(withNavigation({ "OPS/toc.ncx": ncx, "OPS/nav/toc.xhtml": nav })));
  expect(result).toEqual(["From ncx", "text/a.xhtml", [{ href: "text/b.xhtml#p", page: 9 }]]);
});
