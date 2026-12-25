import { strip } from "../../test/helpers/png.mjs";
import { DEVICES } from "./scenes.mjs";
import { stage } from "./stage.mjs";

export const FILM_TIMES = [0, 50, 100, 200, 300, 500, 800, 1500];

const FRAMES_PER_ROW = 4;
const GAP = 12;
const TIME_TO_START_RECORDING = 400;
const TIME_TO_RECEIVE_FRAMES = 400;

const goToEndOfChapter = async () => {
  const { T } = window;
  while (T.last().end.displayed.page < T.last().start.displayed.total) if (!await T.next()) break;
  await T.sleep(1000);
};

/** Asks for the change and gives the time of asking, on the clock of the recorded frames. */
const makeChange = (change) => {
  const { T } = window;
  const changes = {
    "next chapter": () => T.rendition.next(),
    "previous chapter": () => T.rendition.prev(),
    "larger text": () => T.rendition.themes.fontSize("140%"),
    "jump to a chapter": () => T.rendition.display(T.book.spine.get(Math.min(T.book.spine.length - 1, T.last().start.index + 2)).href),
  };
  const asked = Date.now();
  changes[change]();
  return asked;
};

async function startRecording(client) {
  const frames = [];
  client.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
    frames.push({ at: metadata.timestamp * 1000, data });
    // The page may be gone by the time its last frame is acknowledged
    client.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
  });
  await client.send("Page.startScreencast", { format: "png", everyNthFrame: 1 });
  return frames;
}

/** The frames that the browser showed at `FILM_TIMES` after the change. */
async function record(page, change, throttle) {
  const client = await page.context().newCDPSession(page);
  await client.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  const frames = await startRecording(client);
  await page.waitForTimeout(TIME_TO_START_RECORDING);
  const asked = await page.evaluate(makeChange, change);
  await page.waitForTimeout(FILM_TIMES[FILM_TIMES.length - 1] + TIME_TO_RECEIVE_FRAMES);
  await client.send("Page.stopScreencast");
  return FILM_TIMES.map((time) => frames.filter((frame) => frame.at <= asked + time).pop() ?? frames[0]);
}

const frameFigure = (width) => ({ data }, i) => `<figure style="margin:0"><figcaption>${FILM_TIMES[i]} ms</figcaption><img width="${width}" src="data:image/png;base64,${data}"></figure>`;

async function drawStrip(browser, frames, frameWidth) {
  const page = await browser.newPage({ viewport: { width: (frameWidth + GAP) * FRAMES_PER_ROW + GAP, height: 100 } });
  await page.setContent(`<body style="margin:${GAP}px 0 0 ${GAP}px;background:#8a8f98;font:13px sans-serif;display:flex;flex-wrap:wrap;gap:${GAP}px">${frames.map(frameFigure(frameWidth)).join("")}</body>`);
  await page.waitForFunction(() => [...document.images].every((image) => image.complete));
  const image = strip(await page.screenshot({ fullPage: true }));
  await page.close();
  return image;
}

const frameWidthOn = ({ viewport: { width } }) => Math.round(width * (width > 500 ? 0.35 : 0.6));

async function filmLibrary(tools, { lib, scene, book, throttle }) {
  const { page, failed } = await stage(tools, { lib, scene, book });
  try {
    if (failed) return { image: strip(await page.screenshot()), failed };
    if (scene.change === "next chapter") await page.evaluate(goToEndOfChapter);
    const frames = await record(page, scene.change, throttle);
    return { image: await drawStrip(tools.browser, frames, frameWidthOn(DEVICES[scene.device])) };
  } finally {
    await page.context().close();
  }
}

export const takeFilm = async (tools, scene, { book, throttle }) => ({
  original: await filmLibrary(tools, { lib: "original", scene, book, throttle }),
  ours: await filmLibrary(tools, { lib: "ours", scene, book, throttle }),
});
