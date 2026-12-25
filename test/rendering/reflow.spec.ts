import type { Reader } from "../helpers/harness";
import { expect, test } from "./setup";

test("the reader stays at the same text through any number of sizes", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-03.xhtml", options: { width: "100%", height: "100%" } });
  const { before, after, errors } = await reader.call(async () => {
    const { T } = window as any;
    await T.next();
    await T.next();
    const before = T.last().start;
    const { style } = T.viewer();
    for (let i = 0; i < 30; i++) {
      style.width = `${280 + ((i * 137) % 110)}px`;
      style.height = `${400 + ((i * 211) % 400)}px`;
      await T.frame();
      await T.frame();
    }
    style.width = style.height = "";
    await T.sleep(300);
    return { before, after: T.last().start, errors: T.errors };
  });
  expect(after).toEqual(before);
  expect(errors).toEqual([]);
});

const CHANGES = {
  "text size": { method: "themes.fontSize", values: ["140%", "200%", "80%", "100%"] },
  flow: { method: "flow", values: ["scrolled-doc", "paginated", "scrolled", "paginated"] },
};

for (const [name, change] of Object.entries(CHANGES)) {
  test(`the reader stays at the same text through any change of ${name}`, async ({ openOurs }) => {
    const reader = await openOurs("novel", { target: "chapter-04.xhtml" });
    const { before, after, isWordSeen } = await reader.call(async ({ method, values }) => {
      const { T, R } = window as any;
      await T.next();
      const before = T.last().start.cfi;
      const word = R.firstWord();
      const isWordSeen = [];
      for (const value of values) {
        if (method === "flow") T.rendition.flow(value);
        else T.rendition.themes.fontSize(value);
        await T.sleep(400);
        isWordSeen.push(T.pageText().includes(word));
      }
      return { before, after: T.last().start.cfi, isWordSeen };
    }, change);
    expect(isWordSeen).toEqual(change.values.map(() => true));
    expect(after).toBe(before);
  });
}

for (const flow of ["paginated", "scrolled-doc"]) {
  test(`a book opened in a hidden element appears when it is shown, ${flow}`, async ({ openOurs }) => {
    const reader = await openOurs("novel");
    const result = await reader.call(async (flow: string) => {
      const { T, R } = window as any;
      T.rendition.destroy();
      T.viewer().style.display = "none";
      const { rendition } = await R.openAgain("viewer", { flow, width: "100%", height: "100%" });
      const relocated: number[] = [];
      rendition.on("relocated", ({ start }: any) => relocated.push(start.index));
      await rendition.display(2);
      const relocatedWhileHidden = relocated.length;
      T.viewer().style.display = "";
      await T.sleep(400);
      const { layout, container } = rendition.manager;
      return { relocatedWhileHidden, relocated, isAnythingSeen: T.anything(), isFitted: layout.width === container.clientWidth };
    }, flow);
    expect(result).toEqual({ relocatedWhileHidden: 0, relocated: [2], isAnythingSeen: true, isFitted: true });
  });
}

for (const [manager, flow] of [["default", "scrolled-doc"], ["continuous", "scrolled-continuous"]]) {
  test(`a reflow does not undo a scroll whose event has not come yet, ${manager}`, async ({ openOurs }) => {
    const reader = await openOurs("novel", { target: "chapter-03.xhtml", options: { manager, flow } });
    const distance = await reader.call(async () => {
      const { T, R } = window as any;
      const { container } = T.rendition.manager;
      await T.sleep(800);
      container.scrollBy(0, 900);
      await T.sleep(400);
      const view = R.viewOnScreen();
      const before = view.position().top;
      container.scrollBy(0, -600);
      view.reflow();
      await T.sleep(400);
      return view.position().top - before;
    });
    expect(distance).toBe(600);
  });
}

const loadedTextSizes = (T: any): string[] => {
  const { views, preloader } = T.rendition.manager;
  return [...views.all(), ...preloader.views].map(({ contents }) => contents.document.body.style.fontSize);
};

test("the chapter on screen gets its styles at once, and the ones that wait after it", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-03.xhtml" });
  const sizes = await reader.call(async (source) => {
    const { T } = window as any;
    const loadedTextSizes = (0, eval)(`(${source})`);
    await T.sleep(1500);
    T.rendition.themes.fontSize("150%");
    const atOnce = loadedTextSizes(T);
    await T.sleep(1500);
    return { atOnce, later: loadedTextSizes(T) };
  }, String(loadedTextSizes));
  expect(sizes).toEqual({ atOnce: ["150%", "", ""], later: ["150%", "150%", "150%"] });
});

const openRestyled = (reader: Reader, isWaiting: boolean) =>
  reader.call(async (isWaiting) => {
    const { T } = window as any;
    const { themes } = T.rendition;
    if (isWaiting) await T.sleep(1500);
    themes.register("dark", { body: { color: "rgb(1, 2, 3)" } });
    themes.fontSize("120%");
    themes.fontSize("160%");
    themes.select("dark");
    await T.rendition.display("chapter-04.xhtml");
    const { index, contents } = T.rendition.manager.views.last();
    const { body } = contents.document;
    return { index, fontSize: body.style.fontSize, color: getComputedStyle(body).color, pages: T.last().start.displayed.total };
  }, isWaiting);

test("a chapter opened right after a change of styles has all of them", async ({ openOurs }) => {
  const [waiting, loaded] = [
    await openRestyled(await openOurs("novel", { target: "chapter-03.xhtml" }), true),
    await openRestyled(await openOurs("novel", { target: "chapter-01.xhtml" }), false),
  ];
  expect(waiting).toMatchObject({ fontSize: "160%", color: "rgb(1, 2, 3)" });
  expect(waiting).toEqual(loaded);
});

test("a chapter that was loading during a change of size and styles gets both", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-01.xhtml" });
  const result = await reader.call(async () => {
    const { T } = window as any;
    const { rendition } = T;
    const HOOK_TIME = 1200;
    rendition.hooks.content.register(({ sectionIndex }: any) => (sectionIndex === 5 ? T.sleep(HOOK_TIME) : undefined));
    await rendition.display(4);
    await T.sleep(500);
    rendition.resize(300, 500);
    rendition.themes.fontSize("110%");
    await T.sleep(HOOK_TIME + 1000);
    await rendition.display(5);
    const { index, contents } = rendition.manager.views.last();
    const { width, fontSize } = contents.document.body.style;
    return { index, width, fontSize };
  });
  expect(result).toEqual({ index: 5, width: "300px", fontSize: "110%" });
});
