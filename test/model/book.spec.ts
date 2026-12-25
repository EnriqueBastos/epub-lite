import { fixture } from "../fixtures.mjs";
import { bookFiles, CONTAINER, expect, opf, pack, test, xhtml } from "./page";

declare const E: any, bytes: any, state: any;

const CHAPTERS = { "a.xhtml": xhtml("<p>First</p>"), "b%20c.xhtml": xhtml("<p>Second</p>") };
const files = bookFiles(CHAPTERS, { "OPS/b c.xhtml": CHAPTERS["b%20c.xhtml"] });
const small = pack(files);

test("opening reads only what describes the book", async ({ page }) => {
  const read = await page.evaluate(async (zip) => {
    const names: string[] = [];
    const first = new E.Book(bytes(zip));
    const archive = Object.getPrototypeOf(first.archive);
    first.destroy();
    for (const method of ["request", "getBlob", "getText"]) {
      const real = archive[method];
      archive[method] = function (url: string, ...rest: unknown[]) {
        names.push(url);
        return real.call(this, url, ...rest);
      };
    }
    const book = new E.Book(bytes(zip));
    await book.opened;
    await book.ready;
    return names;
  }, fixture("illustrated").bytes.toString("base64"));
  expect(read.sort()).toEqual(["/META-INF/com.apple.ibooks.display-options.xml", "/META-INF/container.xml", "/OEBPS/content.opf", "/OEBPS/nav.xhtml"]);
});

test("a book that cannot be opened rejects everything and says so", async ({ page }) => {
  const missing = { "META-INF/container.xml": CONTAINER };
  const inputs = { empty: pack({}), "no package": pack(missing), "broken package": pack({ ...missing, "OPS/package.opf": "<package>" }) };
  const result = await page.evaluate(async (inputs) => {
    const out: Record<string, unknown> = {};
    const check = async (name: string, book: any, opening?: Promise<unknown>) => {
      const event = new Promise((resolve) => (opening ? opening.catch((error) => resolve(error instanceof Error)) : book.on("openFailed", (error: Error) => resolve(!!error.cause))));
      out[name] = [await event, ...(await Promise.all([book.opened, book.ready, ...Object.values<any>(book.loaded)].map((promise) => state(promise))))].join();
    };
    for (const [name, zip] of Object.entries(inputs)) await check(name, new E.Book(bytes(zip)));
    await check("not a zip", new E.Book(new ArrayBuffer(100)));
    await check("404", new E.Book("/nothing.epub"));
    await check("directory", new E.Book("/nothing/"));
    await check("request", new E.Book("/a.opf", { requestMethod: () => { throw new Error("no"); } }));
    const book = new E.Book();
    await check("open()", book, book.open("/nothing.epub"));
    // Another try with the same book
    await book.open(bytes(Object.values(inputs)[0])).catch(() => {});
    return out;
  }, inputs);
  for (const [name, states] of Object.entries(result)) expect(states, name).toBe(["true", ...Array(10).fill("rejected")].join());
});

test("a second attempt to open works after a failure", async ({ page }) => {
  const title = await page.evaluate(async (zip) => {
    const book = new E.Book();
    await book.open("/nothing.epub").catch(() => {});
    await book.open(bytes(zip));
    return (await book.loaded.metadata).title;
  }, small);
  expect(title).toBe("Small book");
});

test("a second attempt may be with a book of another kind", async ({ page }) => {
  await page.route("http://epub.test/other/**", (route) => {
    const file = files[decodeURIComponent(new URL(route.request().url()).pathname).slice("/other/".length)];
    return file ? route.fulfill({ body: file }) : route.fulfill({ status: 404, body: "" });
  });
  const broken = pack({ "META-INF/container.xml": CONTAINER, "OPS/package.opf": "<package>" });
  const texts = await page.evaluate(async ([broken, zip]) => {
    const after = async (first: any, second: any) => {
      const book = new E.Book();
      await book.open(first).catch(() => {});
      await book.open(second);
      return (await book.spine.get(0).load(book.load.bind(book))).textContent;
    };
    return Promise.all([after("/nothing.epub", "/other/"), after(bytes(broken), "/other/"), after(bytes(broken), bytes(zip)), after("/nothing/", bytes(zip))]);
  }, [broken, small]);
  expect(texts).toEqual(Array(4).fill("TitleFirst"));
});

test("destroy at any moment is quiet, and keeps the promises", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const states = new Set<string>();
    for (let step = 0; step < 40; step++) {
      const book = new E.Book(bytes(zip));
      book.on("openFailed", () => states.add("openFailed"));
      const uses = [book.opened.then(() => book.locations.generate(100)), book.ready, book.coverUrl(), book.opened.then(() => book.spine.first()?.render(book.load.bind(book)))];
      if (step > 30) await new Promise((resolve) => setTimeout(resolve, step - 30));
      else for (let i = 0; i < step * 3; i++) await null;
      book.destroy();
      book.destroy();
      if (![book.opened, book.ready, ...Object.values(book.loaded)].every((promise) => promise instanceof Promise)) states.add("lost promise");
      if (book.spine.get(0) || book.locations.length()) states.add("something left");
      for (const use of uses) use.catch((error) => states.add(`rejected ${error}`));
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
    return [...states];
  }, fixture("novel").bytes.toString("base64"));
  expect(result).toEqual([]);
});

test("every kind of input", async ({ page }) => {
  await page.route("http://epub.test/books/**", (route) => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname).slice("/books/".length);
    if (path === "small.epub") return route.fulfill({ body: Buffer.from(small, "base64") });
    const file = files[path.replace("small/", "")];
    return file ? route.fulfill({ body: file }) : route.fulfill({ status: 404, body: "" });
  });
  const result = await page.evaluate(async (zip) => {
    const open = async (input: any, options?: any) => {
      const book = new E.Book(input, options);
      await book.ready;
      const contents = await book.spine.get(1).load(book.load.bind(book));
      return [book.packaging.metadata.title, book.spine.get(1).url, contents.textContent].join("|");
    };
    const data = bytes(zip);
    const url = URL.createObjectURL(new Blob([data]));
    return {
      buffer: await open(data), view: await open(new Uint8Array(data)), blob: await open(new Blob([data])), file: await open(new File([data], "a.epub")),
      base64: await open(zip, { encoding: "base64" }), openAs: await open(zip, { openAs: "base64" }), blobUrl: await open(url),
      epub: await open("/books/small.epub"), query: await open("/books/small.epub?token=a.b"), absolute: await open("http://epub.test/books/small.epub"),
      directory: await open("/books/small/"), noSlash: await open("/books/small"), opf: await open("/books/small/OPS/package.opf"),
    };
  }, small);
  const remote = "Small book|http://epub.test/books/small/OPS/b%20c.xhtml|TitleSecond";
  const zipped = "Small book|/OPS/b%20c.xhtml|TitleSecond";
  expect(result).toEqual({
    buffer: zipped, view: zipped, blob: zipped, file: zipped, base64: zipped, openAs: zipped, blobUrl: zipped, epub: zipped, query: zipped, absolute: zipped,
    directory: remote, noSlash: remote, opf: remote,
  });
});

test("a JSON manifest", async ({ page }) => {
  const manifest = {
    metadata: { title: "From JSON" }, readingOrder: [{ href: "a.xhtml", type: "text/html" }], resources: [{ rel: ["cover"], href: "cover.png", type: "image/png" }],
    toc: [{ title: "One", href: "a.xhtml", children: [{ title: "Two", href: "a.xhtml#two" }] }],
  };
  await page.route("http://epub.test/web/**", (route) => route.fulfill({ body: route.request().url().endsWith("json") ? JSON.stringify(manifest) : CHAPTERS["a.xhtml"] }));
  const result = await page.evaluate(async () => {
    const book = new E.Book("/web/manifest.json");
    await book.ready;
    await book.spine.get("a.xhtml").load(book.load.bind(book));
    return [book.packaging.metadata.title, await book.coverUrl(), book.navigation.get("a.xhtml#two").label, book.spine.first().document.body.textContent];
  });
  expect(result).toEqual(["From JSON", "http://epub.test/web/cover.png", "Two", "First"]);
});

test("keeps the names that data was saved under", async ({ page }) => {
  const keys = await page.evaluate(async (zip) => {
    const books = [new E.Book(bytes(zip)), new (globalThis as any).ePub.Book(bytes(zip))];
    return Promise.all(books.map((book) => book.ready.then(() => [book.key(), book.key("mine")])));
  }, small);
  expect(keys[0]).toEqual(keys[1]);
});

test("sections are found whatever the way they are written", async ({ page }) => {
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const targets = [undefined, 1, "1", "#c1", "b%20c.xhtml", "b c.xhtml", "b c.xhtml#x", "./b%20c.xhtml", "/OPS/b%20c.xhtml", "epubcfi(/6/4!/4/2)", 7, "", "#no", "no.xhtml", "constructor", null, -1];
    return targets.map((target) => book.spine.get(target)?.index ?? null);
  }, small);
  expect(result).toEqual([0, 1, 1, 1, 1, 1, 1, 1, 1, 1, null, null, null, null, null, null, null]);
});

test("reading goes past what is not linear or not there", async ({ page }) => {
  const zip = pack(bookFiles({}, {
    "OPS/package.opf": opf({
      manifest: ["a", "b", "c", "d"].map((id) => `<item id="${id}" href="${id}.xhtml" media-type="application/xhtml+xml"/>`).join(""),
      spine: '<itemref idref="a" linear="no"/><itemref idref="b"/><itemref idref="lost"/><itemref idref="c" linear="no"/><itemref idref="d"/>',
    }),
  }));
  const result = await page.evaluate(async (zip) => {
    const book = new E.Book(bytes(zip));
    await book.opened;
    const { spine } = book;
    return [spine.first().index, spine.last().index, spine.get().index, ...spine.spineItems.map((s: any) => [s.prev()?.index, s.next()?.index, s.cfiBase])];
  }, zip);
  expect(result).toEqual([1, 4, 1, [undefined, undefined, "/6/2"], [undefined, 4, "/6/4"], [undefined, undefined, "/6/6"], [undefined, undefined, "/6/8"], [1, undefined, "/6/10"]]);
});

test("a stored book opens and shows its images without a connection", async ({ page }) => {
  const chapter = xhtml('<p><img src="i.svg" alt=""/></p>');
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>';
  const stored = bookFiles({ "a.xhtml": chapter }, { "OPS/i.svg": svg });
  stored["OPS/package.opf"] = stored["OPS/package.opf"].replace("</manifest>", '<item id="i" href="i.svg" media-type="image/svg+xml"/></manifest>');
  let connected = true;
  await page.route("http://epub.test/stored/**", (route) => {
    const file = stored[new URL(route.request().url()).pathname.slice("/stored/".length)];
    if (!connected) return route.abort();
    return file ? route.fulfill({ body: file }) : route.fulfill({ status: 404, body: "" });
  });
  const online = await page.evaluate(async () => {
    const book = new E.Book("/stored/", { store: "shelf" });
    await book.ready;
    await book.storage.add(book.resources);
    const output = await book.spine.get(0).render(book.load.bind(book));
    book.destroy();
    return output.includes('src="i.svg"');
  });
  expect(online).toBe(true);
  connected = false;
  const offline = await page.evaluate(async () => {
    const book = new E.Book("/stored/", { store: "shelf" });
    book.storage.online = false;
    await book.ready;
    const output = await book.spine.get(0).render(book.load.bind(book));
    const url = /src="(blob:[^"]+)"/.exec(output)?.[1];
    return url ? (await (await fetch(url)).text()).startsWith("<svg") : output;
  });
  expect(offline).toBe(true);
});

test("a stored epub opens without a connection", async ({ page }) => {
  let connected = true;
  await page.route("http://epub.test/book.epub", (route) => (connected ? route.fulfill({ body: Buffer.from(small, "base64") }) : route.abort()));
  await page.evaluate(async () => {
    const book = new E.Book("/book.epub", { store: "epubs" });
    await book.ready;
    const deadline = Date.now() + 5000;
    while (Date.now() < deadline && !(await book.storage.retrieve("/book.epub", "binary").catch(() => null))) await new Promise((resolve) => setTimeout(resolve, 20));
    book.destroy();
  });
  connected = false;
  const title = await page.evaluate(async () => {
    const book = new E.Book("/book.epub", { store: "epubs" });
    return (await book.loaded.metadata).title;
  });
  expect(title).toBe("Small book");
});

test("a store added before a failed attempt reads from the archive opened later", async ({ page }) => {
  const saved = await page.evaluate(async (zip) => {
    const book = new E.Book(undefined, { store: "retried" });
    await book.open("/nothing.epub").catch(() => {});
    await book.open(bytes(zip));
    return (await book.storage.add(book.resources)).length;
  }, small);
  expect(saved).toBe(2);
});
