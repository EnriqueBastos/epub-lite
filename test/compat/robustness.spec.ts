import { fixture } from "../fixtures.mjs";
import { expect, place, test, type Location, type Reader, type Visit } from "../helpers/harness";

const readChapter = () => {
  const [{ doc }] = T.frames();
  return { text: doc.body.textContent.replace(/\s+/g, " "), heading: doc.querySelector("h1")?.textContent, hasParserMessage: !!doc.querySelector("parsererror") };
};

const HEADINGS = /^(Named\u00a0entity|Unclosed tags|Salt & pepper|Late declaration|Self closing)$/;

for (const { href } of fixture("malformed").chapters.slice(1, -1)) {
  test(`a malformed chapter shows all its text and no parser message: ${href}`, async ({ open }) => {
    const reader = await open("ours", "malformed");
    expect((await reader.do("display", href)).start.href).toBe(href);
    expect(await reader.call(readChapter)).toEqual({ heading: expect.stringMatching(HEADINGS), text: expect.stringMatching(/The last words (— )?are here\./), hasParserMessage: false });
  });
}

test("a book with malformed chapters can be read from end to end", async ({ open }) => {
  const reader = await open("ours", "malformed");
  const visits = await reader.do<Visit[]>("walk", "next", { content: true });
  expect(visits[visits.length - 1].location.atEnd).toBe(true);
  expect(visits.filter((visit) => visit.blank)).toEqual([]);
});

const readPictures = () => {
  const [{ doc }] = T.frames();
  const widths = Object.fromEntries([...doc.querySelectorAll("img")].map((image: any) => [image.id, image.naturalWidth]));
  return { widths, headingColor: doc.defaultView.getComputedStyle(doc.querySelector("h1")).color };
};

test("missing pictures and styles cost only themselves", async ({ open }) => {
  const reader = await open("ours", "missing");
  expect.soft(await reader.call(readPictures)).toEqual({ widths: { one: 210, gone: 0, two: 120 }, headingColor: "rgb(120, 20, 20)" });
  await reader.do("display", "two.xhtml");
  expect.soft(await reader.call(readPictures)).toEqual({ widths: { unlisted: 0, two: 120 }, headingColor: "rgb(120, 20, 20)" });
});

const displayLostChapter = () => T.within(T.rendition.display("lost.xhtml").then(() => "shown", () => "rejected"), 4000, "never settled");

test("a missing chapter does not block the book", async ({ open }) => {
  const reader = await open("ours", "missing");
  expect.soft(await reader.call(displayLostChapter)).not.toBe("never settled");
  expect.soft((await reader.do("display", "four.xhtml"))?.start?.href, "display() after it").toBe("four.xhtml");
  await reader.do("display", "two.xhtml");
  for (let i = 0; i < 6; i++) await reader.do("next");
  expect.soft((await reader.do("last")).start.href, "next() past it").toBe("four.xhtml");
});

const followNextLink = () => T.act(() => {
  T.frames()[0].doc.getElementById("next").click();
  return T.sleep(400);
});

test("file names with spaces, accents and other scripts", async ({ open }) => {
  const reader = await open("ours", "names");
  for (const { href } of fixture("names").chapters) {
    expect.soft((await reader.do("display", href)).start.href).toBe(href);
    expect.soft((await reader.call(readPictures)).widths.pic, href).toBeGreaterThan(0);
  }
  await reader.call(followNextLink);
  expect(place(await reader.do("last"))).toMatch(/^0 1-1/);
});

const summarize = ({ location, pictures }: Visit) => [place(location), pictures.map((picture) => picture.natural)];

const summarizeStart = async (reader: Reader) => (await reader.do<Visit[]>("walk", "next", { limit: 4, content: true })).map(summarize);

for (const [name, book, path] of [["a directory", "epub2", "/unzipped/epub2/"], ["an .opf", "typography", "/unzipped/typography/OEBPS/content.opf"], ["an .epub address", "epub2", "/books/epub2.epub"]]) {
  test(`opens ${name}`, async ({ open }) => {
    const [original, ours, fromBuffer] = [await open("original", "", { path, as: "url" }), await open("ours", "", { path, as: "url" }), await open("ours", book)];
    expect(original.first.start.displayed.total).toBeGreaterThan(1);
    expect(place(ours.first)).toBe(place(original.first));
    expect(ours.first).toEqual(fromBuffer.first);
    expect(await summarizeStart(ours)).toEqual(await summarizeStart(original));
  });
}

const openAs = async ([kind, url]: string[]) => {
  const bytes = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const inputs: Record<string, () => unknown[]> = {
    base64: () => [btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join("")), { encoding: "base64" }],
    Uint8Array: () => [bytes],
    Blob: () => [new Blob([bytes])],
  };
  const book = ePub(...inputs[kind]());
  return T.within(book.opened.then(() => book.packaging.metadata.title), 4000, "never opened");
};

for (const kind of ["base64", "Uint8Array", "Blob"]) {
  test(`opens a book from ${kind}`, async ({ open, server }) => {
    const reader = await open("ours", "epub2");
    expect(await reader.call(openAs, [kind, server.book("epub2")])).toBe("An Older Format");
  });
}

const openDamaged = async ([damage, url]: string[]) => {
  const good = new Uint8Array(await (await fetch(url)).arrayBuffer());
  const damaged: Record<string, () => Uint8Array> = {
    empty: () => new Uint8Array(0),
    text: () => new TextEncoder().encode("not a zip at all"),
    truncated: () => good.slice(0, good.length >> 1),
    corrupt: () => good.map((byte, i) => (i >= 60 && i < good.length - 2000 && i % 3 === 0 ? byte ^ 0x55 : byte)),
  };
  const book = ePub();
  const opening = Promise.resolve(book.open(damaged[damage]().buffer)).then(() => book.opened);
  return T.within(opening.then(() => "opened", (error: unknown) => (error instanceof Error ? "failed" : "failed without an Error")), 4000, "hangs");
};

for (const damage of ["empty", "text", "truncated", "corrupt"]) {
  test(`a file that is no book fails instead of hanging: ${damage}`, async ({ open, server }) => {
    const reader = await open("ours", "epub2");
    expect(await reader.call(openDamaged, [damage, server.book("epub2")])).toBe("failed");
  });
}

const destroyEarly = async ([url, wait]: [string, number]) => {
  const element = document.body.appendChild(document.createElement("div"));
  const book = ePub(await (await fetch(url)).arrayBuffer());
  const rendition = book.renderTo(element, { width: 300, height: 400 });
  const ignore = () => {};
  rendition.display()?.catch?.(ignore);
  await T.sleep(wait);
  rendition.next()?.catch?.(ignore);
  book.destroy();
  await T.sleep(200);
  return T.errors;
};

for (const wait of [0, 1, 5, 20, 60, 120]) {
  test(`destroy ${wait} ms after opening throws nothing`, async ({ open, server }) => {
    const reader = await open("ours", "epub2");
    expect(await reader.call(destroyEarly, [server.book("epub2"), wait])).toEqual([]);
  });
}

const ADD_SCRIPT = `book.spine.hooks.content.register((doc) => {
  const script = doc.createElement("script");
  script.textContent = "document.body.dataset.ran = 'yes'";
  doc.querySelector("body").append(script);
})`;

for (const allowScriptedContent of [false, true]) {
  test(`scripts in a book run only when allowed: ${allowScriptedContent}`, async ({ open }) => {
    const reader = await open("ours", "epub2", { options: { allowScriptedContent }, setup: ADD_SCRIPT });
    expect(await reader.call(() => T.frames()[0].doc.body.dataset.ran === "yes")).toBe(allowScriptedContent);
  });
}
