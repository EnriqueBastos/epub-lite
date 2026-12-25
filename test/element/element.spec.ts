import { bare, elementCode, expect, test } from "./page";

declare const show: (properties: object) => Promise<any>;
declare const viewer: () => any;
declare const told: (type: string, target?: EventTarget) => Promise<any>;
declare const sleep: (time: number) => Promise<void>;
declare const leftovers: () => { frames: number; blobs: number };
declare const frames: () => number;
declare const place: () => [chapter: number, page: number];
declare const placeOf: (location: object) => [chapter: number, page: number];

const NOTHING = { frames: 0, blobs: 0 };

test("shows the book of its attributes, and tells about it", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const events = Promise.all(["ready", "rendered", "relocated"].map((type) => told(type)));
    document.body.innerHTML = `<epub-viewer src="/novel.epub" location="chapter-02.xhtml" font-size="150%" style="height: 600px"></epub-viewer>`;
    const [ready, rendered, relocated] = await events;
    const [contents] = viewer().rendition.getContents();
    return {
      isItsBook: ready.book === viewer().book && ready.rendition === viewer().rendition,
      chapters: ready.book.navigation.toc.length > 0,
      rendered: rendered.section.href,
      relocated: relocated.start.href,
      fontSize: contents.document.body.style.fontSize,
      height: viewer().shadowRoot.querySelector(".epub-container").clientHeight,
    };
  });
  expect(result).toMatchObject({ isItsBook: true, chapters: true, fontSize: "150%", height: 600 });
  expect(result.rendered).toContain("chapter-02.xhtml");
  expect(result.relocated).toContain("chapter-02.xhtml");
});

test("turns pages and goes to places", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub", location: 2 });
    await element.next();
    const next = place();
    await element.prev();
    const previous = place();
    await element.display(3);
    const error = await element.display("nowhere.xhtml").catch((error: Error) => error.message);
    return { next, previous, displayed: place(), error, location: element.location === element.rendition.location.start.cfi };
  });
  expect(result).toEqual({ next: [2, 2], previous: [2, 1], displayed: [3, 1], error: "No Section Found", location: true });
});

test("can be asked for a page before the book is open", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = Object.assign(document.createElement("epub-viewer"), { src: "/novel.epub", style: "height: 600px" }) as any;
    await Promise.all([element.next(), element.display(1)]);
    document.body.append(element);
    await element.display(2);
    return place();
  });
  expect(result).toEqual([2, 1]);
});

bare("takes the properties set before it was defined", async ({ page }) => {
  await page.evaluate(() => {
    const element = Object.assign(document.createElement("epub-viewer"), { src: "/novel.epub", location: 2, fontSize: "150%", style: "height: 600px" });
    document.body.append(element);
    Object.assign(window, { isLocated: told("relocated", document) });
  });
  await page.addScriptTag({ content: elementCode });
  await page.addScriptTag({ content: elementCode });
  const result = await page.evaluate(async () => {
    await (window as any).isLocated;
    return { place: place(), fontSize: viewer().rendition.getContents()[0].document.body.style.fontSize, own: Object.keys(viewer()).includes("src") };
  });
  expect(result).toEqual({ place: [2, 1], fontSize: "150%", own: false });
});

for (const kind of ["ArrayBuffer", "Blob"]) {
  test(`opens a book from its bytes: ${kind}`, async ({ page }) => {
    const result = await page.evaluate(async (kind) => {
      const response = await fetch("/novel.epub");
      await show({ src: kind === "Blob" ? await response.blob() : await response.arrayBuffer(), location: 1 });
      return place();
    }, kind);
    expect(result).toEqual([1, 1]);
  });
}

const CHANGES = {
  flow: { value: "scrolled", check: () => viewer().rendition.manager.isPaginated, expected: false },
  spread: { value: "none", check: () => viewer().rendition.layout().divisor, expected: 1 },
  manager: { value: "continuous", check: () => viewer().rendition.manager.name, expected: "continuous" },
  fontSize: { value: "150%", check: () => viewer().rendition.getContents()[0].document.body.style.fontSize, expected: "150%" },
  theme: {
    value: { body: { color: "rgb(1, 2, 3)" } },
    check: () => {
      const { body, defaultView } = viewer().rendition.getContents()[0].document;
      return defaultView.getComputedStyle(body).color;
    },
    expected: "rgb(1, 2, 3)",
  },
};

for (const [name, { value, check, expected }] of Object.entries(CHANGES)) {
  test(`a change of ${name} keeps the book and the place, and can be undone`, async ({ page }) => {
    await page.setViewportSize({ width: 1000, height: 800 });
    await page.evaluate(async () => {
      const element = await show({ src: "/novel.epub", location: 2 });
      (window as any).firstBook = element.book;
      await element.next();
    });
    const before = await page.evaluate(check);
    const set = ([name, value]: [string, unknown]) => {
      viewer()[name] = value;
      return sleep(400);
    };
    await page.evaluate(set, [name, value] as [string, unknown]);
    expect(await page.evaluate(check)).toBe(expected);
    expect(await page.evaluate(() => [viewer().book === (window as any).firstBook, viewer().rendition.location.start.index])).toEqual([true, 2]);
    await page.evaluate(set, [name, null] as [string, unknown]);
    expect(await page.evaluate(check)).toBe(before);
  });
}

test("goes to a percentage, once it knows how long the book is", async ({ page }) => {
  const percentage = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub", location: 0.5 });
    return element.rendition.location.start.percentage;
  });
  expect(percentage).toBeGreaterThan(0.45);
  expect(percentage).toBeLessThan(0.55);
});

test("the last place wins when an earlier one takes longer to be found", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub" });
    element.location = 0.9;
    await sleep(0);
    element.location = 1;
    await sleep(600);
    return place();
  });
  expect(result).toEqual([1, 1]);
});

test("a location that comes back from its own event neither moves the reader nor is told again", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub", location: 2 });
    const places: number[][] = [];
    let last = "";
    element.addEventListener("relocated", ({ detail }: CustomEvent) => {
      places.push(placeOf(detail));
      // As a framework does: later, with the last value
      last = detail.start.cfi;
      setTimeout(() => (element.location = last));
    });
    await Promise.all([element.next(), element.next()]);
    await sleep(300);
    return places;
  });
  expect(result).toEqual([[2, 2], [2, 3]]);
});

test("the same theme written again changes nothing", async ({ page }) => {
  const count = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub", theme: { p: { color: "red" } } });
    let count = 0;
    element.rendition.themes.default = () => count++;
    element.theme = { p: { color: "red" } };
    await sleep(50);
    return count;
  });
  expect(count).toBe(0);
});

test("another src takes the place of the book, from its beginning, and leaves nothing of the first", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/illustrated.epub", location: 2 });
    const first = element.book;
    const relocated = told("relocated");
    element.src = "/novel.epub";
    const location = await relocated;
    const isClosed = !first.isOpen;
    const book = element.book.packaging.metadata.title;
    element.src = null;
    await sleep(50);
    return { place: placeOf(location), isClosed, book, open: element.book, left: leftovers() };
  });
  expect(result).toEqual({ place: [0, 1], isClosed: true, book: expect.any(String), open: undefined, left: NOTHING });
});

test("only the last of many books is opened", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => requests.push(new URL(request.url()).pathname));
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub" });
    for (const name of ["illustrated", "epub2", "arabic"]) element.src = `/${name}.epub`;
    await sleep(5);
    element.src = "/epub2.epub";
    await sleep(800);
    return { url: element.src, frames: frames(), containers: element.shadowRoot.querySelectorAll(".epub-container").length };
  });
  expect(requests).toEqual(["/novel.epub", "/arabic.epub", "/epub2.epub"]);
  expect(result.containers).toBe(1);
  expect(result.frames).toBeLessThanOrEqual(3);
});

test("leaves nothing when it is removed, and comes back at the same place", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/illustrated.epub", location: 1 });
    await element.next();
    const before = element.location;
    element.remove();
    await sleep(50);
    const left = { ...leftovers(), inside: element.shadowRoot.querySelectorAll("iframe").length };
    const relocated = told("relocated");
    document.body.append(element);
    await relocated;
    const after = element.location;
    for (const delay of [0, 1, 5, 20, 60]) {
      element.remove();
      document.body.append(element);
      await sleep(delay);
    }
    element.remove();
    await sleep(300);
    return { isSamePlace: before === after, left, finally: leftovers() };
  });
  expect(result).toEqual({ isSamePlace: true, left: { ...NOTHING, inside: 0 }, finally: NOTHING });
});

test("can be moved", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub", location: 2 });
    const box = document.body.appendChild(document.createElement("section"));
    const relocated = told("relocated");
    box.append(element);
    const moved = placeOf(await relocated);
    const { book } = element;
    if (!("moveBefore" in document.body)) return { moved, isKept: true };
    (document.body as any).moveBefore(element, null);
    await element.next();
    return { moved, isKept: element.book === book && place()[1] === 2 };
  });
  expect(result).toEqual({ moved: [2, 1], isKept: true });
});

test("tells once about a book that is not there, without unhandled errors", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const errors: Error[] = [];
    document.addEventListener("bookerror", (event) => errors.push((event as CustomEvent).detail));
    document.body.append(Object.assign(document.createElement("epub-viewer"), { src: "/none.epub" }));
    await sleep(300);
    const relocated = told("relocated");
    viewer().src = "/novel.epub";
    await relocated;
    return errors.map((error) => error instanceof Error);
  });
  expect(result).toEqual([true]);
});

test("tells about a selection", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub", location: 1 });
    const selected = told("selected");
    const [{ document, window }] = element.rendition.getContents();
    window.getSelection().selectAllChildren(document.querySelector("p"));
    const { cfiRange, contents } = await selected;
    return { cfiRange, text: contents.range(cfiRange).toString().length > 0 };
  });
  expect(result).toEqual({ cfiRange: expect.stringMatching(/^epubcfi\(.+\)$/), text: true });
});

test("is a block, and can be hidden", async ({ page }) => {
  const displays = await page.evaluate(async () => {
    const element = await show({ src: "/novel.epub" });
    const shown = getComputedStyle(element).display;
    element.hidden = true;
    return [shown, getComputedStyle(element).display];
  });
  expect(displays).toEqual(["block", "none"]);
});
