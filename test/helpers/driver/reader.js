import { frame, sleep, within } from "./clock.js";
import { frames, viewer } from "./screen.js";
import { session } from "./session.js";

const EVENTS = ["started", "attached", "rendered", "displayed", "displayError", "displayerror", "relocated", "locationChanged", "resized", "removed", "markClicked", "selected", "layout"];
const OPEN_TIMEOUT = 15000;
const DISPLAY_TIMEOUT = 8000;
const TURN_TIMEOUT = 2500;
const FONT_TIMEOUT = 1000;
const POLL = 4;

export const plain = (value) => JSON.parse(JSON.stringify(value ?? null));

const relocated = () => session.log.filter((entry) => entry.type === "relocated");

export const relocations = () => relocated().length;

export const last = () => plain(relocated().pop()?.value);

const loggedValue = (type, value) => (type === "relocated" ? value : type === "rendered" || type === "displayed" ? value?.href : undefined);

function logEvents() {
  for (const type of EVENTS) session.rendition.on(type, (value) => session.log.push({ type, at: performance.now(), value: loggedValue(type, value) }));
}

const waitForFonts = () => Promise.all(frames().map(({ doc }) => within(doc.fonts.ready, FONT_TIMEOUT)));

/** Waits until no event has come for `quiet` ms and the fonts are in. */
export async function settle(quiet = 40) {
  let seen = -1;
  while (seen !== session.log.length) {
    seen = session.log.length;
    await frame();
    await sleep(quiet);
  }
  await waitForFonts();
  await frame();
}

const messageOf = (error) => ({ error: error?.message ?? String(error) });

async function waitForRelocation(before, timeout) {
  const limit = performance.now() + timeout;
  while (relocations() === before && performance.now() < limit) await sleep(POLL);
  return relocations() > before;
}

/** Runs an action. Gives the location reported last once things settle, null if none is, or `{ error }`. */
export async function act(action, timeout = TURN_TIMEOUT) {
  const before = relocations();
  const failure = await within(Promise.resolve().then(action).then(() => null, messageOf), timeout, null);
  if (failure) return failure;
  if (!await waitForRelocation(before, timeout)) return null;
  await settle();
  return last();
}

/**
 * Opens a book and shows its first page, or `target`.
 * @param {string} url
 * @param {{ as?: "buffer" | "url", options?: object, book?: object, target?: string, setup?: string }} [settings]
 * `setup` is the body of a function of `rendition` and `book`, run before anything is shown
 */
export async function open(url, { as = "buffer", options = {}, target, book = {}, setup = "" } = {}) {
  const input = as === "buffer" ? await (await fetch(url)).arrayBuffer() : url;
  session.log.length = 0;
  session.book = window.ePub(input, book);
  session.rendition = session.book.renderTo(viewer(), { width: innerWidth, height: innerHeight, ...options });
  logEvents();
  new Function("rendition", "book", setup)(session.rendition, session.book);
  return act(() => session.rendition.display(target), OPEN_TIMEOUT);
}

/** Runs the body of a function of `rendition` and `book`, and waits for what it sets off. */
export async function run(code, pause = 250) {
  new Function("rendition", "book", code)(session.rendition, session.book);
  await sleep(pause);
  await settle();
}

export const display = (target) => act(() => session.rendition.display(target), DISPLAY_TIMEOUT);
export const next = () => act(() => session.rendition.next());
export const prev = () => act(() => session.rendition.prev());

export async function scrollBy(element, distance) {
  return act(() => { element.scrollBy(0, distance); return sleep(300); });
}
