import { strip } from "../../test/helpers/png.mjs";
import { DEVICES, isFraction } from "./scenes.mjs";

const NIGHT = { background: "#14161a", color: "#d9d6cf" };
const TEXT_ELEMENTS = "p, h1, h2, h3, h4, li, td, th, blockquote, dt, dd, figcaption";
const NIGHT_RULES = { body: { background: `${NIGHT.background} !important`, color: `${NIGHT.color} !important` }, [TEXT_ELEMENTS]: { color: `${NIGHT.color} !important` } };
const QUIET_BEFORE_PICTURE = 250;

function setupOf({ theme, fontSize }) {
  const night = `rendition.themes.register("night", ${JSON.stringify(NIGHT_RULES)}); rendition.themes.select("night");`;
  return (theme === "dark" ? night : "") + (fontSize ? `rendition.themes.fontSize("${fontSize}");` : "");
}

async function openHost({ browser, server }, lib, scene) {
  const context = await browser.newContext(DEVICES[scene.device]);
  const page = await context.newPage();
  await page.goto(server.host(lib));
  if (scene.theme === "dark") await page.addStyleTag({ content: `html, body, #viewer { background: ${NIGHT.background} !important; }` });
  return page;
}

const findTarget = async ([chapter, fraction, isRelative]) => {
  const { spine } = window.T.book;
  const index = isRelative ? Math.max(1, Math.round(chapter * (spine.length - 1))) : chapter;
  return fraction ? window.T.cfiAt(index, fraction) : spine.get(index).href;
};

const targetOf = (page, { at }) => (typeof at === "string" ? at : page.evaluate(findTarget, [...at, isFraction(at[0])]));

const highlightPassage = () => {
  const { T } = window;
  const { node } = T.pieces()[60];
  const range = node.ownerDocument.createRange();
  range.setStart(node, 0);
  range.setEnd(node, Math.min(node.length, 160));
  T.rendition.annotations.highlight(T.book.spine.get(T.last().start.index).cfiFromRange(range), {}, () => {});
};

const failureOf = (location) => (location?.start ? undefined : location?.error ?? "no location");

/**
 * Opens a book at the place of a scene. Without `target` the place is worked out here, by the tests and not the library.
 * A library that cannot show it gives `failed`, and whatever it has on screen is its picture.
 */
export async function stage(tools, { lib, scene, book, target }) {
  const page = await openHost(tools, lib, scene);
  const options = scene.flow ? { flow: scene.flow } : {};
  const opened = await page.evaluate(([url, settings]) => window.T.open(url, settings), [tools.server.book(book), { options, setup: setupOf(scene) }]);
  if (failureOf(opened)) return { page, failed: `does not open: ${failureOf(opened)}` };
  const place = target ?? await targetOf(page, scene);
  const shown = await page.evaluate((to) => window.T.display(to), place);
  if (failureOf(shown)) return { page, target: place, failed: `does not show the place: ${failureOf(shown)}` };
  if (scene.hasHighlight) await page.evaluate(highlightPassage);
  await page.evaluate((quiet) => window.T.settle(quiet), QUIET_BEFORE_PICTURE);
  return { page, target: place };
}

export async function takeStill(tools, scene, book) {
  const shots = {};
  let target;
  for (const lib of ["original", "ours"]) {
    const staged = await stage(tools, { lib, scene, book, target });
    target ??= staged.target;
    shots[lib] = { image: strip(await staged.page.screenshot()), failed: staged.failed };
    await staged.page.context().close();
  }
  return shots;
}
