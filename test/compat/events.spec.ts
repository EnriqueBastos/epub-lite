import { expect, test, type Reader, type Visit } from "../helpers/harness";

const COMPARED_EVENTS = ["started", "attached", "rendered", "displayed", "locationChanged", "relocated"];

/** Takes the events logged so far, as "type" or "type href". */
const takeEvents = (types: string[]) => T.log.splice(0).filter((entry: any) => types.includes(entry.type)).map(({ type, value }: any) => (typeof value === "string" ? `${type} ${value}` : type));

async function eventsOf(reader: Reader, method: string, ...args: unknown[]): Promise<string[]> {
  await reader.do(method, ...args);
  return reader.call(takeEvents, COMPARED_EVENTS);
}

const isRendered = (event: string) => event.startsWith("rendered");

test("events come in the same order", async ({ both }) => {
  const { original, ours } = await both("novel", { target: "chapter-01.xhtml" });
  for (const step of [["settle"], ["next"], ["display", "chapter-05.xhtml"]] as [string, ...unknown[]][]) {
    const [theirs, mine] = [await eventsOf(original, ...step), await eventsOf(ours, ...step)];
    // In the original "rendered" races against "relocated", and either can win
    expect.soft(mine.filter((event) => !isRendered(event)), step[0]).toEqual(theirs.filter((event) => !isRendered(event)));
    expect.soft(mine.filter(isRendered), step[0]).toEqual(theirs.filter(isRendered));
    if (mine.some(isRendered)) expect.soft(mine.findIndex(isRendered), "rendered comes before relocated").toBeLessThan(mine.indexOf("relocated"));
  }
});

test("every chapter shown is announced once, with its view", async ({ open }) => {
  const reader = await open("ours", "epub2");
  await reader.do("run", "window.announced = []; rendition.on('rendered', (section, view) => announced.push([section.href, !!view.contents && view.document === view.contents.document]))");
  await reader.do<Visit[]>("walk", "next");
  expect(await reader.call(() => (window as any).announced)).toEqual([2, 3, 4, 5].map((part) => [`text/part${part}.html`, true]));
});

const selectText = () => {
  const selected = new Promise((resolve) => T.rendition.on("selected", (cfi: string, contents: any) => resolve([cfi, contents.window.getSelection().toString()])));
  const [{ doc }] = T.frames();
  const node = T.texts(doc)[3];
  doc.defaultView.getSelection().setBaseAndExtent(node, 2, node, 12);
  return T.within(selected, 2000, "nothing");
};

test("selecting text reports its CFI range", async ({ both }) => {
  const { original, ours } = await both("novel", { target: "chapter-02.xhtml" });
  const theirs = await original.call(selectText);
  expect(theirs).not.toBe("nothing");
  expect(await ours.call(selectText)).toEqual(theirs);
});

const REGISTER_HOOKS = `
  window.hooked = [];
  window.inputs = [];
  rendition.hooks.content.register((contents) => { hooked.push([contents.sectionIndex, contents.document.querySelector("h1").textContent]); });
  book.opened.then(() => book.spine.hooks.serialize.register((output, section) => { section.output = section.output.replace("</h1>", " +</h1>"); }));
  for (const type of ["click", "keyup", "mousedown", "touchstart"]) rendition.on(type, (event, contents) => inputs.push([event.type, !!contents]));`;

const sendInput = () => {
  const [{ doc }] = T.frames();
  for (const type of ["mousedown", "click"]) doc.querySelector("p").dispatchEvent(new MouseEvent(type, { bubbles: true }));
  doc.dispatchEvent(new KeyboardEvent("keyup", { key: "ArrowRight", bubbles: true }));
  const { hooked, inputs } = window as any;
  return { firstHooked: hooked[0], inputs };
};

test("input events and hooks reach the application", async ({ both }) => {
  const { original, ours } = await both("epub2", { setup: REGISTER_HOOKS });
  const theirs = await original.call(sendInput);
  expect(theirs.firstHooked[1]).toMatch(/ \+$/);
  expect(await ours.call(sendInput)).toEqual(theirs);
});
