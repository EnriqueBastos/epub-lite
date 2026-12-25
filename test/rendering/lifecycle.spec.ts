import { expect, test } from "./setup";

for (const delay of [0, 1, 4, 10, 25, 60, 150]) {
  test(`destroy() ${delay} ms after display() settles what was pending and leaves nothing`, async ({ openOurs }) => {
    const reader = await openOurs("novel");
    const result = await reader.call(async (delay: number) => {
      const { T, R } = window as any;
      T.book.destroy();
      const { book, rendition } = await R.openAgain("viewer", { width: 390, height: 600 });
      const pending = Promise.allSettled([rendition.display(3), rendition.next()]);
      await T.sleep(delay);
      rendition.destroy();
      const isSettled = await T.within(pending.then(() => true), 1000, false);
      const elements = T.viewer().childElementCount;
      book.destroy();
      await T.sleep(300);
      return { isSettled, elements, errors: T.errors, blobs: T.blobs().live };
    }, delay);
    expect(result).toEqual({ isSettled: true, elements: 0, errors: [], blobs: 0 });
  });
}

test("destroying a book that never arrives settles what was pending", async ({ openOurs }) => {
  const reader = await openOurs("novel");
  await reader.page.route("**/never.epub", () => {});
  const isSettled = await reader.call(async () => {
    const { T, ePub } = window as any;
    T.book.destroy();
    const book = ePub("/never.epub");
    const rendition = book.renderTo("viewer", { width: 390, height: 600 });
    const pending = Promise.allSettled([rendition.display(), rendition.next()]);
    await T.sleep(100);
    book.destroy();
    return T.within(pending.then(() => true), 1000, false);
  });
  expect(isSettled).toBe(true);
});

test("reads without what the browsers before 2022 do not have", async ({ openOurs }) => {
  const reader = await openOurs("novel");
  const result = await reader.call(async () => {
    const { T, R } = window as any;
    T.book.destroy();
    const missing: [any, string[]][] = [
      [Array.prototype, ["at", "findLast"]], [String.prototype, ["at", "replaceAll"]], [Object, ["hasOwn"]],
      [window, ["DecompressionStream", "requestIdleCallback", "structuredClone"]],
    ];
    missing.forEach(([owner, names]) => names.forEach((name) => delete owner[name]));
    const { book, rendition } = await R.openAgain("viewer", { width: 390, height: 600 });
    await rendition.display(1);
    await rendition.next();
    const { cfi } = rendition.location.start;
    await rendition.display(cfi);
    return { place: R.placeOf(rendition.location), hasLocations: (await book.locations.generate(1000)).length > 10, errors: T.errors };
  });
  expect(result).toEqual({ place: [1, 2], hasLocations: true, errors: [] });
});

test("no listener of the window is left, and `unload` is never listened to", async ({ openOurs }) => {
  const reader = await openOurs("novel");
  const result = await reader.call(async () => {
    const { T, R } = window as any;
    const listeners: { type: string; signal?: AbortSignal }[] = [];
    const { addEventListener } = window;
    window.addEventListener = ((type: string, listener: any, options: any) => {
      listeners.push({ type, signal: options?.signal });
      addEventListener.call(window, type, listener, options);
    }) as typeof window.addEventListener;
    const { rendition } = await R.openAgain(T.viewer(), { width: 390, height: 600 });
    await rendition.display(1);
    rendition.destroy();
    return { types: listeners.map(({ type }) => type), left: listeners.filter(({ signal }) => !signal?.aborted) };
  });
  expect(result.types).toContain("resize");
  expect(result.types).not.toContain("unload");
  expect(result.left).toEqual([]);
});

test("two renditions of one book do not disturb each other", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-02.xhtml" });
  const result = await reader.call(async () => {
    const { T, R } = window as any;
    const box = document.createElement("div");
    document.body.append(box);
    const other = T.book.renderTo(box, { width: 300, height: 300 });
    await other.display(3);
    await other.next();
    await T.next();
    const together = [T.rendition, other].map(({ location }) => R.placeOf(location));
    T.rendition.destroy();
    await other.next();
    return { together, alone: R.placeOf(other.location) };
  });
  expect(result).toEqual({ together: [[2, 2], [3, 2]], alone: [3, 3] });
});

test("chapters run no scripts unless they are allowed", async ({ openOurs }) => {
  const reader = await openOurs("novel");
  expect(await reader.call(() => document.querySelector("iframe")!.getAttribute("sandbox"))).toBe("allow-same-origin");
});
