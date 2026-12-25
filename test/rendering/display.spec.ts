import { expect, test } from "./setup";

test("places that do not exist are refused, and the reader goes on", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-02.xhtml" });
  const result = await reader.call(async () => {
    const { T, R } = window as any;
    let errorEvents = 0;
    T.rendition.on("displayerror", () => errorEvents++);
    const outcomes = [];
    for (const target of ["nowhere.xhtml", 999, "epubcfi(/6/998!/4/2)"]) {
      outcomes.push(await T.rendition.display(target).then(() => "shown", (error: Error) => error.message));
    }
    return { outcomes, errorEvents, next: R.placeOf(await T.next()) };
  });
  expect(result).toEqual({ outcomes: Array(3).fill("No Section Found"), errorEvents: 3, next: [2, 2] });
});

test("a chapter that is missing is refused by display() and skipped by next()", async ({ openOurs }) => {
  const reader = await openOurs("missing");
  const result = await reader.call(async () => {
    const { T } = window as any;
    const lost = T.book.spine.spineItems.findIndex((section: any) => section.href.includes("lost"));
    const isRefused = await T.rendition.display(lost).then(() => false, () => true);
    let location = await T.display(lost - 1);
    let errorEvents = 0;
    T.rendition.on("displayerror", () => errorEvents++);
    while (location.start.index < lost && !location.atEnd) location = await T.next();
    return { isRefused, isSkipped: location.start.index > lost, errorEvents };
  });
  expect(result).toEqual({ isRefused: true, isSkipped: true, errorEvents: 1 });
});

test("the last display() wins and the others resolve", async ({ openOurs }) => {
  const reader = await openOurs("novel");
  const result = await reader.call(async () => {
    const { T } = window as any;
    T.log.length = 0;
    const displayed = await Promise.all([3, 5, 7, 2].map((index) => T.rendition.display(index)));
    await T.sleep(300);
    const rendered = T.log.filter((entry: any) => entry.type === "rendered").map((entry: any) => entry.value);
    return { displayed: displayed.map((section) => section?.index ?? null), rendered, at: T.last().start.index };
  });
  expect(result).toEqual({ displayed: [null, null, null, 2], rendered: ["chapter-02.xhtml"], at: 2 });
});

test.describe("the element", () => {
  test("can be inside a shadow root", async ({ openOurs }) => {
    const reader = await openOurs("novel");
    const size = await reader.call(async () => {
      const { R } = window as any;
      const host = document.createElement("div");
      host.style.cssText = "width:300px;height:400px";
      document.body.append(host);
      const inside = document.createElement("div");
      inside.style.height = "100%";
      host.attachShadow({ mode: "open" }).append(inside);
      const { rendition } = await R.openAgain(inside);
      await rendition.display(2);
      const { clientWidth, clientHeight } = rendition.manager.container;
      return [clientWidth, clientHeight];
    });
    expect(size).toEqual([300, 400]);
  });

  for (const [title, options, expected] of [
    ["can have no height", undefined, [350, 844]],
    ["is given by its id, with a size of its own", { width: 280, height: "50vh" }, [280, 422]],
  ] as const) {
    test(title, async ({ openOurs }) => {
      const reader = await openOurs("novel");
      const size = await reader.call(async (options) => {
        const { T, R } = window as any;
        T.rendition.destroy();
        T.viewer().style.cssText = "width:350px;height:auto";
        const { rendition } = await R.openAgain("viewer", options);
        await rendition.display(2);
        const { clientWidth, clientHeight } = rendition.manager.container;
        return [clientWidth, clientHeight];
      }, options);
      expect(size).toEqual(expected);
    });
  }

  for (const [flow, page, isWindowScrolled] of [["paginated", 2, false], ["scrolled-doc", 3, true]] as const) {
    test(`can be the body, ${flow}`, async ({ openOurs }) => {
      const reader = await openOurs("novel");
      const result = await reader.call(async (flow: string) => {
        const { T, R } = window as any;
        T.rendition.destroy();
        T.viewer().remove();
        document.documentElement.style.cssText = document.body.style.cssText = "height:auto;overflow:visible";
        const { rendition } = await R.openAgain(document.body, { flow });
        await rendition.display(2);
        const pages: number[] = [];
        rendition.on("relocated", ({ start }: any) => pages.push(start.displayed.page));
        if (flow === "paginated") await rendition.next();
        else window.scrollBy(0, innerHeight * 1.5);
        await T.sleep(400);
        return { pages, isWindowScrolled: scrollY > 0, isTooWide: document.documentElement.scrollWidth > innerWidth };
      }, flow);
      expect(result).toEqual({ pages: [page], isWindowScrolled, isTooWide: false });
    });
  }
});

test("a manager and a view of one's own", async ({ openOurs }) => {
  const reader = await openOurs("novel");
  const result = await reader.call(async () => {
    const { T, R } = window as any;
    const { manager, View } = T.rendition;
    const calls = { views: 0, turns: 0 };
    class OwnView extends View { constructor(...args: any[]) { super(...args); calls.views++; } }
    class OwnManager extends manager.constructor { next() { calls.turns++; return super.next(); } }
    T.rendition.destroy();
    const { rendition } = await R.openAgain("viewer", { width: 390, height: 600, manager: OwnManager, view: OwnView });
    await rendition.display(2);
    await rendition.next();
    return { isOwn: rendition.manager instanceof OwnManager, hasViews: calls.views > 0, turns: calls.turns, place: R.placeOf(rendition.location) };
  });
  expect(result).toEqual({ isOwn: true, hasViews: true, turns: 1, place: [2, 2] });
});

test("a link inside the book goes to its fragment and back", async ({ openOurs }) => {
  const reader = await openOurs("typography");
  const visits = await reader.call(async () => {
    const { T } = window as any;
    await T.display(T.book.spine.spineItems.findIndex((section: any) => section.href.includes("note")));
    const { document: chapter } = T.rendition.getContents()[0];
    const follow = async (id: string) => {
      await T.act(() => chapter.querySelector(`a[href="#${id}"]`).click());
      const offset = chapter.defaultView.frameElement.getBoundingClientRect().left;
      const left = offset + chapter.getElementById(id).getBoundingClientRect().left;
      return { isOnScreen: left >= 0 && left < innerWidth, page: T.last().start.displayed.page };
    };
    return [await follow("note12"), await follow("ref1")];
  });
  expect(visits.map((visit) => visit.isOnScreen)).toEqual([true, true]);
  expect(visits[0].page).toBeGreaterThan(visits[1].page);
});

test("a click on a mark is reported once, also with a finger", async ({ openOurs }) => {
  const reader = await openOurs("novel", { target: "chapter-02.xhtml" });
  const clicks = await reader.call(() => {
    const { T } = window as any;
    let clicks = 0;
    T.rendition.on("markClicked", () => clicks++);
    const [{ doc }] = T.frames();
    const cfi = T.rendition.getContents()[0].cfiFromNode(doc.querySelector("p"));
    T.rendition.annotations.mark(cfi);
    const mark = T.viewer().querySelector("[ref='epubjs-mk']");
    mark.dispatchEvent(new TouchEvent("touchstart", { bubbles: true }));
    mark.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    return clicks;
  });
  expect(clicks).toBe(1);
});
