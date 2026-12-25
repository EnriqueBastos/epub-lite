// Runs in the page, next to the test driver. Times what is on screen by looking at it, not by what the library reports.
const { T } = window;

const OPEN_TIMEOUT = 30_000;
const CHANGE_TIMEOUT = 20_000;
const PAUSE_OF_A_READER = 1000;
const TIMED_TURNS = 8;
const TURNS_FOR_WORK = 10;
const LONG_TASK_BUDGET = 50;
const PAGES_WORTH_JUMPING = 6;
const LOCATION_SIZE = 1600;
const LARGER_TEXT = "140%";

const longTasks = [];
new PerformanceObserver((list) => longTasks.push(...list.getEntries())).observe({ type: "longtask" });

let location = null;

const isLastPage = () => location.end.displayed.page >= location.start.displayed.total;

async function waitUntil(isDone, timeout) {
  const limit = performance.now() + timeout;
  while (!isDone() && performance.now() < limit) await T.sleep(1);
  if (!isDone()) throw new Error(`Nothing happened in ${timeout} ms`);
}

const longestSince = (time) => Math.max(0, ...longTasks.filter(({ startTime }) => startTime >= time).map(({ duration }) => duration));

const frameIds = new Map();

function idOf(iframe) {
  if (!frameIds.has(iframe)) frameIds.set(iframe, frameIds.size);
  return frameIds.get(iframe);
}

/** Changes whenever the screen does: another chapter, the same one at another place, or in another text size. */
const signature = () => T.frames().map(({ iframe, doc }) => {
  const { left, top } = iframe.getBoundingClientRect();
  const { fontSize } = doc.defaultView.getComputedStyle(doc.body);
  return `${idOf(iframe)} ${Math.round(left)} ${Math.round(top)} ${fontSize}`;
}).join("|");

/** Looks at every frame until stopped: when something new was painted, and for how long there was nothing to see. */
function watchScreen() {
  const before = signature();
  const watch = { paintedAt: 0, blank: 0, isRunning: true };
  const afterPaint = new MessageChannel();
  afterPaint.port1.onmessage = () => { watch.paintedAt ||= performance.now(); };
  let previous = { at: performance.now(), isBlank: false };
  const look = () => {
    const current = { at: performance.now(), isBlank: !T.anything() };
    if (previous.isBlank) watch.blank += current.at - previous.at;
    if (!watch.paintedAt && !current.isBlank && signature() !== before) afterPaint.port2.postMessage(0);
    previous = current;
    if (watch.isRunning) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  return watch;
}

const relocatedAt = (index) => T.log.filter(({ type }) => type === "relocated")[index].at;

async function startChange(action) {
  const reports = T.relocations();
  const watch = watchScreen();
  const start = performance.now();
  action();
  await waitUntil(() => T.relocations() > reports && watch.paintedAt, CHANGE_TIMEOUT);
  return { start, watch, relocated: relocatedAt(reports) - start, painted: watch.paintedAt - start };
}

/** Times an action until its result is painted. Blank time counts until a moment after that. */
async function timeChange(action) {
  const { watch, ...times } = await startChange(action);
  await T.sleep(50);
  watch.isRunning = false;
  await T.frame();
  return { ...times, blank: watch.blank };
}

async function timeSettledChange(action) {
  await T.settle();
  return timeChange(action);
}

const median = (values) => values.sort((a, b) => a - b)[values.length >> 1];

function createReader(buffer) {
  T.book = window.ePub(buffer);
  T.rendition = T.book.renderTo(T.viewer(), { width: innerWidth, height: innerHeight });
  T.rendition.on("relocated", (value) => {
    location = value;
    T.log.push({ type: "relocated", at: performance.now(), value });
  });
}

async function waitForContent() {
  const limit = performance.now() + OPEN_TIMEOUT;
  while (!T.anything()) {
    if (performance.now() > limit) throw new Error("Never opened");
    await T.frame();
  }
  await T.painted();
}

async function measureOpening(buffer) {
  const start = performance.now();
  createReader(buffer);
  T.rendition.display();
  await waitForContent();
  const shown = performance.now();
  await waitUntil(() => location, OPEN_TIMEOUT);
  // The browser reports long tasks some time after they ended
  await T.sleep(PAUSE_OF_A_READER);
  const tasks = longTasks.filter(({ startTime }) => startTime >= start - 1 && startTime < shown).map(({ duration }) => duration);
  return { open: shown - start, openBlocked: tasks.reduce((sum, duration) => sum + duration - LONG_TASK_BUDGET, 0), openLongest: Math.max(0, ...tasks) };
}

async function textLength(index) {
  const section = T.book.spine.get(index);
  const root = await section.load(T.book.load.bind(T.book));
  const { length } = root.textContent;
  section.unload();
  return length;
}

/** Chapters with a neighbour on both sides, the longest first. */
async function innerChapters() {
  const linear = T.book.spine.spineItems.filter((section) => section.linear);
  const chapters = [];
  for (const { index } of linear.slice(1, -1)) chapters.push({ index, length: await textLength(index) });
  return chapters.sort((a, b) => b.length - a.length).map(({ index }) => index);
}

/** The longest chapter to turn pages in, one of usual length to go on from, and a short one, away from each other. */
async function pickChapters() {
  const chapters = await innerChapters();
  const awayFrom = (index) => chapters.filter((other) => Math.abs(other - index) > 1);
  const [long] = chapters;
  const usual = awayFrom(long)[chapters.length >> 2] ?? chapters[chapters.length - 1];
  return { long, usual, short: awayFrom(usual).pop() ?? long };
}

async function measureJump(index) {
  const { painted, blank } = await timeSettledChange(() => T.rendition.display(index));
  return { jump: painted, jumpBlank: blank };
}

async function measureTurns() {
  const turns = [];
  while (turns.length < TIMED_TURNS && !isLastPage()) turns.push(await timeSettledChange(() => T.rendition.next()));
  if (!turns.length) return {};
  return { turnRelocated: median(turns.map(({ relocated }) => relocated)), turnPainted: median(turns.map(({ painted }) => painted)) };
}

async function turnPage() {
  const reports = T.relocations();
  T.rendition.next();
  await waitUntil(() => T.relocations() > reports, CHANGE_TIMEOUT);
}

/** Without looking at the screen, which costs layout work of its own. */
async function measureTurnWork() {
  const before = await window.taskTime();
  let turns = 0;
  for (; turns < TURNS_FOR_WORK && !isLastPage(); turns++) await turnPage();
  const after = await window.taskTime();
  return turns ? { turnWork: (after - before) / turns } : {};
}

async function goToEndOfChapter() {
  const { index, displayed } = location.start;
  if (displayed.total - displayed.page > PAGES_WORTH_JUMPING) {
    const target = await T.cfiAt(index, 0.96);
    await timeSettledChange(() => T.rendition.display(target));
  }
  while (!isLastPage()) await turnPage();
}

async function measureNextChapter(index) {
  await timeSettledChange(() => T.rendition.display(index));
  await goToEndOfChapter();
  await T.sleep(PAUSE_OF_A_READER);
  const { start, painted, blank } = await timeSettledChange(() => T.rendition.next());
  await T.sleep(PAUSE_OF_A_READER);
  return { nextChapter: painted, nextChapterBlank: blank, nextChapterLongest: longestSince(start) };
}

async function measurePreviousChapter() {
  const { painted, blank } = await timeSettledChange(() => T.rendition.prev());
  return { previousChapter: painted, previousChapterBlank: blank };
}

/** For a reader who skims: the change comes before anything could be prepared. */
async function measureHastyChange(index) {
  const end = await T.cfiAt(index, 0.9999);
  await T.settle();
  const { watch } = await startChange(() => T.rendition.display(end));
  watch.isRunning = false;
  if (!isLastPage()) return {};
  const { painted, blank } = await timeChange(() => T.rendition.next());
  return { hastyChapter: painted, hastyChapterBlank: blank };
}

/** The original does not report a new location after this, so only the screen tells when it is done. */
async function measureLargerText(index) {
  await timeSettledChange(() => T.rendition.display(index));
  await T.sleep(PAUSE_OF_A_READER);
  const watch = watchScreen();
  const start = performance.now();
  T.rendition.themes.fontSize(LARGER_TEXT);
  await waitUntil(() => watch.paintedAt, CHANGE_TIMEOUT);
  await T.sleep(PAUSE_OF_A_READER);
  watch.isRunning = false;
  return { largerText: watch.paintedAt - start, largerTextBlank: watch.blank, largerTextLongest: longestSince(start) };
}

async function measureLocations() {
  const start = performance.now();
  await T.book.locations.generate(LOCATION_SIZE);
  return { locations: performance.now() - start };
}

window.measureReader = async (url) => {
  const buffer = await (await fetch(url)).arrayBuffer();
  const opening = await measureOpening(buffer);
  const memory = await window.measureMemory();
  const { long, usual, short } = await pickChapters();
  return {
    ...opening,
    ...memory,
    ...await measureJump(long),
    ...await measureTurns(),
    ...await measureTurnWork(),
    ...await measureNextChapter(usual),
    ...await measurePreviousChapter(),
    ...await measureHastyChange(short),
    ...await measureLocations(),
    ...await measureLargerText(long),
  };
};
