import { bookFiles, CONTAINER, opf, pack, xhtml, type Files } from "../model/page";
import type { Reader } from "../helpers/harness";
import { expect, test } from "./setup";

const LENGTH = 100_000;
const PATIENCE = 3000;
const TEXT = "<p>Some text to read.</p>";
const NAV = '<item id="nav" href="nav.xhtml" properties="nav" media-type="application/xhtml+xml"/>';

const chapter = (body: string, head?: string): Files => bookFiles({ "one.xhtml": xhtml(TEXT + body, head) });

/** A book of one chapter whose list of pages leads to that address. */
const withPageList = (href: string): Files => ({
  "META-INF/container.xml": CONTAINER,
  "OPS/package.opf": opf({
    manifest: `<item id="c0" href="one.xhtml" media-type="application/xhtml+xml"/>${NAV}`,
    spine: '<itemref idref="c0"/>',
  }),
  "OPS/one.xhtml": xhtml(TEXT),
  "OPS/nav.xhtml": xhtml(`<nav epub:type="page-list"><ol><li><a href="${href}">1</a></li></ol></nav>`),
});

interface ShowOptions {
  target?: number;
  width?: number;
}

/** Index of the last section on screen, or the message of the error. */
const show = (reader: Reader, files: Files, { target, width = 390 }: ShowOptions = {}) =>
  reader.call(async ([data, target, width]) => {
    const { T, ePub } = window as any;
    T.book.destroy();
    const rendition = ePub(data, { encoding: "base64" }).renderTo("viewer", { width, height: 600 });
    const outcome = rendition.display(target).then(() => rendition.location.end.index, (error: Error) => error.message);
    return T.within(outcome, 10_000, "never shown");
  }, [pack(files), target, width] as const);

const SLOW_TO_READ: Record<string, Files> = {
  "a CFI that never closes": withPageList(`package.opf#epubcfi(/6/2[${"^".repeat(200)})`),
  "a viewport without values": chapter("", `<title>t</title><meta name="viewport" content="${"a".repeat(LENGTH)}"/>`),
  "a string of a style that never closes": chapter("", `<title>t</title><style>p { content: "${'\\"'.repeat(LENGTH)}\n }</style>`),
};

for (const [name, files] of Object.entries(SLOW_TO_READ)) {
  test(`does not hang with ${name}`, async ({ openOurs }) => {
    const reader = await openOurs("epub2");
    const start = Date.now();
    expect(await show(reader, files)).toBe(0);
    expect(Date.now() - start).toBeLessThan(PATIENCE);
  });
}

test("a <link> inside a drawing does not stop its chapter", async ({ openOurs }) => {
  const drawing = '<svg xmlns="http://www.w3.org/2000/svg"><link rel="stylesheet" href="a.css"/></svg>';
  expect(await show(await openOurs("epub2"), chapter(drawing))).toBe(0);
});

const COMIC_LENGTH = 60_000;

const longComic = (): Files => {
  const numbers = Array.from({ length: COMIC_LENGTH }, (_, i) => i);
  return {
    "META-INF/container.xml": CONTAINER,
    "OPS/package.opf": opf({
      metadata: '<meta property="rendition:layout">pre-paginated</meta>',
      manifest: numbers.map((i) => `<item id="c${i}" href="${i}.xhtml" media-type="application/xhtml+xml"/>`).join(""),
      spine: numbers.map((i) => `<itemref idref="c${i}"/>`).join(""),
    }),
    ...Object.fromEntries(numbers.slice(-2).map((i) => [`OPS/${i}.xhtml`, xhtml(TEXT)])),
  };
};

test("a comic of thousands of pages opens at the last one", async ({ openOurs }) => {
  const last = COMIC_LENGTH - 1;
  expect(await show(await openOurs("epub2"), longComic(), { target: last, width: 1000 })).toBe(last);
});

const clickLink = async () => {
  const { T } = window as any;
  const frame = document.querySelector("iframe")!;
  frame.contentDocument!.querySelector("a")!.click();
  await T.sleep(400);
  return frame.contentDocument?.body.textContent;
};

for (const href of ["https:/other.test/", "https:\\\\other.test/", "https:other.test/", "data:text/html,other", "about:blank"]) {
  test(`a link to another page does not take the place of the chapter: ${href}`, async ({ openOurs }) => {
    const reader = await openOurs("epub2");
    await reader.page.route("https://other.test/**", (route) => route.fulfill({ body: "other" }));
    await show(reader, chapter(`<p><a href="${href}">link</a></p>`));
    expect(await reader.call(clickLink)).toContain("Some text to read.");
  });
}
