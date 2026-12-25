import { fixture } from "../fixtures.mjs";
import { expect, test, xhtml } from "./page";

declare const E: any, ePub: any, bytes: any, xml: any, random: any;

for (const name of ["novel", "typography", "cjk", "epub2"]) {
  for (const ignoreClass of [undefined, "ignored"]) {
    test(`makes and finds the CFIs of epub.js: ${name}${ignoreClass ? ", ignoring a class" : ""}`, async ({ page }) => {
      const result = await page.evaluate(async ([zip, ignoreClass]) => {
        const book = new E.Book(bytes(zip));
        await book.opened;
        const pick = random(11);
        const wrong: unknown[] = [];
        let count = 0;
        for (const section of book.spine.spineItems) {
          const doc = (await section.load(book.load.bind(book))).ownerDocument as Document;
          const texts = () => E.textNodes(doc.body) as Text[];
          if (ignoreClass) {
            for (let i = 0; i < 40; i++) {
              const node = texts()[pick(texts().length)];
              if (node.length < 4 || (node.parentNode as Element).className === ignoreClass) continue;
              const range = doc.createRange();
              const from = pick(node.length - 2);
              range.setStart(node, from);
              range.setEnd(node, from + 1 + pick(node.length - from - 1));
              const span = doc.createElementNS("http://www.w3.org/1999/xhtml", "span");
              span.className = ignoreClass;
              range.surroundContents(span);
            }
          }
          const nodes = texts();
          const elements = [...doc.body.querySelectorAll("*")];
          const place = (node: Node, offset: number) => {
            const range = doc.createRange();
            range.setStart(doc.body, 0);
            range.setEnd(node, offset);
            return range.toString().length;
          };
          for (let i = 0; i < 120; i++) {
            const range = doc.createRange();
            const inElement = !ignoreClass && i % 5 === 4;
            const point = (): [Node, number] => {
              if (inElement) {
                const element = elements[pick(elements.length)];
                return [element, pick(element.childNodes.length + 1)];
              }
              const node = nodes[pick(nodes.length)];
              return [node, pick(node.length + 1)];
            };
            range.setStart(...point());
            if (i % 3) range.setEnd(...point());
            const theirs = new ePub.CFI(range, section.cfiBase, ignoreClass).toString();
            const mine = new E.EpubCFI(range, section.cfiBase, ignoreClass).toString();
            count++;
            if (mine !== theirs || new E.EpubCFI(theirs).toString() !== theirs) wrong.push([mine, theirs]);
            const found = new E.EpubCFI(theirs).toRange(doc, ignoreClass);
            if (!found) wrong.push([theirs, "not found"]);
            else if (!inElement && (place(found.startContainer, found.startOffset) !== place(range.startContainer, range.startOffset) || found.toString() !== range.toString())) {
              wrong.push([theirs, found.toString(), range.toString()]);
            }
            const node = i % 2 ? nodes[pick(nodes.length)] : elements[pick(elements.length)];
            const cfis = [ePub.CFI, E.EpubCFI].map((Cfi) => new Cfi(node, section.cfiBase, ignoreClass).toString());
            if (cfis[0] !== cfis[1]) wrong.push(cfis);
          }
        }
        return { count, wrong: wrong.slice(0, 5) };
      }, [fixture(name).bytes.toString("base64"), ignoreClass] as const);
      expect(result.wrong).toEqual([]);
      expect(result.count).toBeGreaterThan(300);
    });
  }
}

test("ids with characters that mean something in a CFI", async ({ page }) => {
  const ids = ["a,b", "a/b", "a:b", "a!b", "a(b)", "a]b", "a[b]c", "a^b", "a^]b", "ñ é", "a.b;c=d"];
  const body = ids.map((id) => `<p id="${id}">One <em>two ${id}</em> three</p>`).join("");
  const wrong = await page.evaluate(([markup, ids]) => {
    const doc = xml(markup);
    return (ids as string[]).flatMap((id) => {
      const element = doc.getElementById(id);
      const range = doc.createRange();
      range.setStart(element.firstChild, 1);
      range.setEnd(element.querySelector("em").firstChild, 3);
      const cfi = new E.EpubCFI(range, "/6/4[ch,1]").toString();
      const parsed = new E.EpubCFI(cfi);
      const escaped = new E.EpubCFI(cfi.replace(`[${id}]`, `[${id.replace(/[\^[\](),;=]/g, "^$&")}]`));
      const good =
        cfi === new ePub.CFI(range, "/6/4[ch,1]").toString() && parsed.toString() === cfi && parsed.spinePos === 1 &&
        [parsed, escaped].every((one) => one.toRange(doc)?.toString() === range.toString());
      return good ? [] : [[id, cfi, parsed.toRange(doc)?.toString(), escaped.toRange(doc)?.toString()]];
    });
  }, [xhtml(body), ids] as const);
  expect(wrong).toEqual([]);
});

test("resolves a CFI in a book that has changed", async ({ page }) => {
  const markup = xhtml('<p id="one">First</p><p id="two">Second <b>word</b></p><p><img alt=""/></p><p>\n<img alt=""/>\n</p>');
  const texts = await page.evaluate((markup) => {
    const doc = xml(markup);
    const at = (cfi: string) => {
      const range = new E.EpubCFI(`epubcfi(/6/2!${cfi})`).toRange(doc);
      return range && [range.startContainer.textContent, range.startOffset, range.toString()];
    };
    return {
      pastTheEnd: at("/4/2/1:99"),
      rangePastTheEnd: at("/4/4,/1:2,/2/1:99"),
      idMoved: at("/4/2[two]/1:3"),
      idGone: at("/4/4[gone]/1:3"),
      image: at("/4/6/1:1"),
      afterImage: at("/4/8/1:2"),
      noElement: at("/4/40/1:0"),
      noText: at("/4/4/9:0"),
      onlySection: at("")?.[1],
    };
  }, markup);
  expect(texts).toEqual({
    pastTheEnd: ["First", 5, ""],
    rangePastTheEnd: ["Second ", 2, "cond word"],
    idMoved: ["Second ", 3, ""],
    idGone: ["Second ", 3, ""],
    image: ["", 1, ""],
    afterImage: ["\n\n", 2, ""],
    noElement: null,
    noText: null,
    onlySection: 0,
  });
});

test("goes on when the text has been split in pieces", async ({ page }) => {
  const found = await page.evaluate((markup) => {
    const doc = xml(markup);
    const text = doc.querySelector("p").firstChild;
    text.splitText(4).splitText(5);
    const range = new E.EpubCFI("epubcfi(/6/2!/4/2,/1:6,/1:15)").toRange(doc);
    return [range.toString(), range.startContainer.data];
  }, xhtml("<p>The quick brown fox</p>"));
  expect(found).toEqual(["ick brown", "quick"]);
});

test("a comment does not break the offsets after something ignored", async ({ page }) => {
  const found = await page.evaluate((markup) => {
    const doc = xml(markup);
    const text = doc.querySelector("p").lastChild;
    const range = doc.createRange();
    range.setStart(text, 2);
    range.setEnd(text, 6);
    // epub.js counts the comment, and then it cannot find the place itself
    return [E, { EpubCFI: ePub.CFI }].map(({ EpubCFI }: any) =>
      new E.EpubCFI(new EpubCFI(range, "/6/2", "hl").toString()).toRange(doc, "hl").toString());
  }, xhtml('<p>A <span class="hl">long</span> text<!-- a comment of some length --> and more</p>'));
  expect(found).toEqual(["nd m", "nd m"]);
});

test("compares in reading order", async ({ page }) => {
  const sorted = [
    "epubcfi(/6/2!/4/2/1:9)", "epubcfi(/6/4!/4)", "epubcfi(/6/4!/4/1:3)", "epubcfi(/6/4!/4/2)", "epubcfi(/6/4!/4/2/1:0)",
    "epubcfi(/6/4!/4/2,/1:3,/3:1)", "epubcfi(/6/4!/4/2/1:10)", "epubcfi(/6/4!/4/2/2/1:0)", "epubcfi(/6/4!/4/2/3:0)",
    "epubcfi(/6/4!/4/10[id]/1:0)", "epubcfi(/6/12!/4/2/1:0)",
  ];
  const orders = await page.evaluate((sorted) => {
    const { compare } = new E.EpubCFI();
    return sorted.flatMap((one, i) => sorted.map((two, j) => compare(one, two) === Math.sign(i - j)));
  }, sorted);
  expect(orders.every(Boolean)).toBe(true);
});

test("odd input", async ({ page }) => {
  const result = await page.evaluate(() => {
    const cfi = new E.EpubCFI("epubcfi(/6/4[ch1]!/4/2,/1:1,/3:5)");
    const collapsed = [true, false].map((toStart) => {
      const copy = new E.EpubCFI(cfi.toString());
      copy.collapse(toStart);
      return copy.toString();
    });
    const invalid = ["epubcfi()", "epubcfi(/6)", "epubcfi(!)", "epubcfi(/6/4!/4[open/2:x)"].map((text) => new E.EpubCFI(text).spinePos);
    let error;
    try {
      new E.EpubCFI("chapter.xhtml");
    } catch (thrown) {
      error = (thrown as Error).name;
    }
    return { same: new E.EpubCFI(cfi) === cfi, collapsed, invalid, error, base: new E.EpubCFI(null, "/6/8").spinePos };
  });
  expect(result).toEqual({
    same: true, collapsed: ["epubcfi(/6/4[ch1]!/4/2/1:1)", "epubcfi(/6/4[ch1]!/4/2/3:5)"],
    invalid: [-1, -1, -1, 1], error: "TypeError", base: 3,
  });
});
