import { expect, test } from "../helpers/harness";

const readStyles = () => {
  const [{ doc }] = T.frames();
  const styleOf = (element: Element) => {
    const { color, backgroundColor, fontSize, fontFamily, lineHeight, fontStyle, position } = doc.defaultView.getComputedStyle(element);
    return { color, backgroundColor, fontSize, fontFamily, lineHeight, fontStyle, position };
  };
  return { body: styleOf(doc.body), p: styleOf(doc.querySelector("p")), h1: styleOf(doc.querySelector("h1") ?? doc.body), classes: doc.body.className };
};

const STEPS = [
  'rendition.themes.register({ light: { body: { background: "rgb(250, 240, 230)" } } }); rendition.themes.select("light")',
  'rendition.themes.default({ h1: { "font-style": "italic" } })',
  'rendition.themes.register("dark", { body: { background: "#111 !important", color: "#eee" }, p: { "line-height": "2" } })',
  'rendition.themes.select("dark")',
  'rendition.themes.fontSize("125%")',
  'rendition.themes.font("monospace")',
  'rendition.themes.override("color", "rgb(1, 2, 3)", true)',
  'rendition.themes.removeOverride("color")',
];

test("themes: rules, select, override", async ({ both }) => {
  const { original, ours } = await both("epub2");
  for (const step of STEPS) {
    await Promise.all([original.do("run", step), ours.do("run", step)]);
    expect.soft(await ours.call(readStyles), step).toEqual(await original.call(readStyles));
  }
  await Promise.all([original.do("display", 3), ours.do("display", 3)]);
  expect.soft(await ours.call(readStyles), "in a chapter opened later").toEqual(await original.call(readStyles));
});

const DARK_THEN_LIGHT = 'rendition.themes.register({ dark: { body: { background: "#111 !important", color: "#eee !important" } }, light: { body: { background: "rgb(250, 240, 230)" } } }); rendition.themes.select("dark")';

/** The original keeps every theme it ever applied, and a dark one goes on winning with its !important. */
test("choosing another theme takes the previous one off", async ({ open, server }) => {
  const reader = await open("ours", "epub2", { setup: DARK_THEN_LIGHT });
  const dark = await reader.call(readStyles);
  expect.soft([dark.body.backgroundColor, dark.body.color, dark.classes]).toEqual(["rgb(17, 17, 17)", "rgb(238, 238, 238)", "dark"]);
  await reader.do("run", 'rendition.themes.select("light")');
  const light = await reader.call(readStyles);
  expect.soft([light.body.backgroundColor, light.body.color, light.classes]).toEqual(["rgb(250, 240, 230)", "rgb(0, 0, 0)", "light"]);
  await reader.do("run", `rendition.themes.registerUrl("remote", "${server.url}/unzipped/fixed/OEBPS/css/fixed.css"); rendition.themes.select("remote")`);
  const remote = await reader.call(readStyles);
  expect.soft([remote.body.backgroundColor, remote.p.position, remote.classes]).toEqual(["rgba(0, 0, 0, 0)", "absolute", "remote"]);
});

test("a theme registered as css reaches every chapter", async ({ open }) => {
  const reader = await open("ours", "epub2", { setup: 'rendition.themes.registerCss("sepia", "p { color: rgb(9, 8, 7); }"); rendition.themes.select("sepia")' });
  for (const index of [0, 1, 3]) {
    await reader.do("display", index);
    expect.soft((await reader.call(readStyles)).p.color, `chapter ${index}`).toBe("rgb(9, 8, 7)");
  }
});

const turnToNextChapter = async () => {
  const { index } = T.last().start;
  while (T.last().start.index === index) await T.next();
};

test("a chapter prepared before a theme change is shown with the new theme", async ({ open }) => {
  const reader = await open("ours", "epub2");
  await reader.do("sleep", 1200);
  await reader.do("run", 'rendition.themes.default({ p: { color: "rgb(3, 2, 1)" } }); rendition.themes.fontSize("140%")');
  await reader.call(turnToNextChapter);
  const { p, body } = await reader.call(readStyles);
  expect([p.color, body.fontSize]).toEqual(["rgb(3, 2, 1)", "22.4px"]);
});
