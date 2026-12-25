const SAMPLE_COLUMNS = [0.08, 0.15, 0.3, 0.5, 0.7, 0.92];
const SAMPLE_ROWS = [0.05, 0.12, 0.2, 0.3, 0.4, 0.5, 0.6, 0.75, 0.9];

export const viewer = () => document.getElementById("viewer");

export const intersect = (a, b) => ({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) });

export const area = () => intersect(viewer().getBoundingClientRect(), { left: 0, top: 0, right: innerWidth, bottom: innerHeight });

export function containsCenter(clip, rect) {
  const x = (rect.left + rect.right) / 2;
  const y = (rect.top + rect.bottom) / 2;
  return x > clip.left && x < clip.right && y > clip.top && y < clip.bottom;
}

const isClipping = (element) => element !== document.body && element !== document.documentElement && getComputedStyle(element).overflow !== "visible";

function clipOf(iframe) {
  let clip = area();
  for (let element = iframe.parentElement; element; element = element.parentElement) if (isClipping(element)) clip = intersect(clip, element.getBoundingClientRect());
  return clip;
}

/** Turns rects of the chapter document into rects of the host page. */
function mapperOf(iframe) {
  const box = iframe.getBoundingClientRect();
  const scaleX = box.width / iframe.offsetWidth;
  const scaleY = box.height / iframe.offsetHeight;
  const { clientLeft, clientTop } = iframe;
  return (rect) => ({
    left: box.left + (rect.left + clientLeft) * scaleX,
    right: box.left + (rect.right + clientLeft) * scaleX,
    top: box.top + (rect.top + clientTop) * scaleY,
    bottom: box.top + (rect.bottom + clientTop) * scaleY,
  });
}

function isOnScreen(iframe) {
  if (!iframe.contentDocument?.body || !iframe.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return false;
  const seen = intersect(iframe.getBoundingClientRect(), clipOf(iframe));
  return seen.right - seen.left > 1 && seen.bottom - seen.top > 1;
}

/** Chapters the reader can see. Those prepared out of sight are left out. */
export const frames = () => [...viewer().querySelectorAll("iframe")].filter(isOnScreen).map((iframe) => ({ iframe, doc: iframe.contentDocument, clip: clipOf(iframe), map: mapperOf(iframe) }));

export const scroller = () => [...viewer().querySelectorAll("*")].find((element) => /auto|scroll/.test(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight);

function hasContentAt({ doc, map, clip }, column, row) {
  const origin = map({ left: 0, top: 0, right: 0, bottom: 0 });
  const x = clip.left + (clip.right - clip.left) * column - origin.left;
  const y = clip.top + (clip.bottom - clip.top) * row - origin.top;
  const hit = doc.elementFromPoint(x, y);
  return !!hit && hit !== doc.body && hit !== doc.documentElement;
}

const hasContent = (chapter) => chapter.doc.readyState !== "loading" && SAMPLE_ROWS.some((row) => SAMPLE_COLUMNS.some((column) => hasContentAt(chapter, column, row)));

/** Whether anything can be seen, by looking at a few points: cheap enough for every frame. */
export const anything = () => frames().some(hasContent);
