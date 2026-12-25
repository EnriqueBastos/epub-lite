import { expect, manifest, pack, PNG, test } from "./page";

declare const E: any, open: any, live: Set<string>, outcome: any;

const FILES = { "OEBPS/ch1.xhtml": '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>ñ</p></body></html>', "OEBPS/a.png": PNG };

test("saves a book and gives it back offline", async ({ page, context }) => {
  const input = { zip: pack(FILES), manifest: manifest(FILES) };
  const saved = await page.evaluate(async ({ zip, manifest }) => {
    const { archive, resources } = await open(zip, manifest);
    const calls: string[] = [];
    const requester = (url: string, type?: string) => (calls.push(`${type} ${url}`), archive.request(url, type));
    const store = new E.Store("reader", requester, (path: string) => "/OEBPS/" + path);
    const added = await store.add(resources);
    await store.add(resources);
    const once = [...calls];
    await store.add(resources, true);
    const put = await store.put("/OEBPS/a.png");
    store.destroy();
    return { sizes: added.map((data: ArrayBuffer) => data.byteLength), once, forced: calls.length, put: put.byteLength };
  }, input);
  expect(saved).toEqual({ sizes: [Buffer.byteLength(FILES["OEBPS/ch1.xhtml"]), PNG.length], once: ["binary /OEBPS/ch1.xhtml", "binary /OEBPS/a.png"], forced: 4, put: PNG.length });

  // Another visit, without a connection
  await page.reload();
  await page.evaluate(() => {
    const g = globalThis as any;
    g.store = new E.Store("reader", () => Promise.reject(new Error("no network")));
    g.events = [];
    g.store.on("offline", (store: any) => g.events.push(["offline", store === g.store]));
    g.store.on("online", () => g.events.push("online"));
  });
  await context.setOffline(true);
  await page.waitForFunction(() => !(globalThis as any).store.online);
  const offline = await page.evaluate(async () => {
    const store = (globalThis as any).store;
    const url = await store.createUrl("/OEBPS/a.png");
    const same = url === (await store.createUrl("/OEBPS/a.png"));
    const result = {
      text: (await store.request("/OEBPS/ch1.xhtml")).querySelector("p").textContent,
      raw: (await store.getText("/OEBPS/ch1.xhtml")).length,
      blob: [(await store.request("/OEBPS/a.png", "blob")).size, (await store.getBlob("/OEBPS/a.png")).type],
      binary: (await store.retrieve("/OEBPS/a.png", "binary")).byteLength,
      base64: (await store.getBase64("/OEBPS/a.png")).slice(0, 22),
      base64Url: (await store.createUrl("/OEBPS/a.png", { base64: true })).slice(0, 22),
      same,
      live: live.size,
      missing: await outcome(store.request("/none.xhtml")),
      missingUrl: await outcome(store.createUrl("/none.png")),
      missingText: await outcome(store.getText("/none.txt")),
      after: 0,
    };
    store.destroy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    result.after = live.size;
    return result;
  });
  expect(offline).toEqual({
    text: "ñ", raw: FILES["OEBPS/ch1.xhtml"].length, blob: [PNG.length, "image/png"], binary: PNG.length,
    base64: "data:image/png;base64,", base64Url: "data:image/png;base64,", same: true, live: 1,
    missing: { error: "File not found in storage: /none.xhtml" }, missingUrl: { error: "File not found: /none.png" }, missingText: { value: undefined }, after: 0,
  });
  await context.setOffline(false);
  expect(await page.evaluate(() => (globalThis as any).events)).toEqual([["offline", true]]);
});

test("an online request downloads the file once and saves it, for when the network fails", async ({ page }) => {
  const result = await page.evaluate(async () => {
    let works = true;
    const calls: unknown[][] = [];
    const chapter = '<html xmlns="http://www.w3.org/1999/xhtml"><body><p>hello</p></body></html>';
    const store = new E.Store("requests", async (...args: unknown[]) => {
      calls.push(args);
      if (!works) throw new Error("no network");
      return new TextEncoder().encode(chapter).buffer;
    });
    const read = async (...args: unknown[]) => (await store.request("/a.xhtml", ...args)).querySelector("p").textContent;
    const first = await read(null, true, { "X-Token": "t" });
    for (let i = 0; i < 50 && !(await store.getText("/a.xhtml")); i++) await new Promise((resolve) => setTimeout(resolve, 10));
    const once = [...calls];
    works = false;
    return { once, first, second: await read(), type: (await store.request("/a.xhtml", "blob")).type, missing: await outcome(store.request("/b.txt")) };
  });
  expect(result).toEqual({
    once: [["/a.xhtml", "binary", true, { "X-Token": "t" }]],
    first: "hello", second: "hello", type: "application/xhtml+xml", missing: { error: "no network" },
  });
});

test("opens what localforage saved for epub.js", async ({ page }) => {
  await page.addScriptTag({ path: "node_modules/localforage/dist/localforage.min.js" });
  const text = await page.evaluate(async () => {
    const old = (globalThis as any).localforage.createInstance({ name: "old-reader" });
    await old.setItem(encodeURIComponent("/OEBPS/a.txt"), new TextEncoder().encode("from before").buffer);
    return new E.Store("old-reader").getText("/OEBPS/a.txt");
  });
  expect(text).toBe("from before");
});
