import { firstBox, MEDIA, naturalSize, type Size } from "./boxes";
import { fitFigures } from "./figures";

/** Attribute of what has been checked. Its value is what the styles below do to it. */
const FIT = "data-epubjs-fit";
const FREE = "free";
const RESIZED = "resized";
const UNCHANGED = "unchanged";
const REDUCED = "reduced";
const BROKEN = "broken";
const WRAPPED = "wrapped";

const WIDTH = "--epubjs-width";
const HEIGHT = "--epubjs-height";
const FONT_SIZE = "--epubjs-font-size";

/** A pixel more or less comes from rounding. */
const ROUNDING = 1;
const DISTORTION = 0.03;
/** The text of a table is not made smaller than this. */
const SMALLEST_TEXT = 0.5;
const TIMES_REDUCED = 2;
/** Borders do not get smaller with the text, which has to make up for them. */
const FOR_BORDERS = 0.97;

/** Styles to come after the ones of the book. */
export const FIT_STYLES = `
[${FIT}=${FREE}]{max-width:none!important;max-height:none!important}
[${FIT}=${RESIZED}],:is(table,pre)[${FIT}]{max-width:100%!important;min-width:0!important;box-sizing:border-box!important}
[${FIT}=${RESIZED}]{width:var(${WIDTH})!important;height:var(${HEIGHT})!important;min-height:0!important;max-height:none!important;object-fit:contain!important}
table[${FIT}]{font-size:var(${FONT_SIZE})!important}
table[${FIT}] :is(td,th){white-space:normal!important;padding-inline:2px!important}
[${FIT}=${BROKEN}] *,pre[${FIT}]{overflow-wrap:anywhere!important}
[${FIT}=${BROKEN}]{hyphens:auto!important}
pre[${FIT}]{white-space:pre-wrap!important;overflow:visible!important}`;

const mark = (element: Element, value: string): void => element.setAttribute(FIT, value);

function ratioOf(picture: Element): number | undefined {
  const size = naturalSize(picture);
  return size && size.width / size.height;
}

function isDistorted(picture: Element, { width, height }: Size): boolean {
  const ratio = ratioOf(picture);
  return !!ratio && height > 0 && Math.abs(width / height / ratio - 1) > DISTORTION;
}

/** What the width of an element has to be multiplied by for all of it to be seen; 1 or more if it already is. */
function widthRatio(element: Element, room: Size): number {
  const available = Math.min(room.width, element.parentElement!.clientWidth || room.width);
  return Math.min(
    (available + ROUNDING) / firstBox(element).width,
    (element.clientWidth + ROUNDING) / element.scrollWidth,
  );
}

function isLarger(a: Size, b: Size): boolean {
  return a.width > b.width + ROUNDING || a.height > b.height + ROUNDING;
}

function setSize(picture: HTMLElement, { width, height }: Size): void {
  picture.style.setProperty(WIDTH, `${width}px`);
  picture.style.setProperty(HEIGHT, `${height}px`);
  mark(picture, RESIZED);
}

const smallest = (box: Size, room: Size): Size => ({ width: Math.min(box.width, room.width), height: Math.min(box.height, room.height) });

/** Gives a picture the largest size inside of a box that keeps its proportions. */
function resize(picture: HTMLElement, box: Size, room: Size): void {
  const ratio = ratioOf(picture) ?? box.width / box.height;
  const { width, height } = smallest(box, room);
  const fitted = Math.min(width, height * ratio);
  setSize(picture, { width: fitted, height: fitted / ratio });
}

/** A cover, for instance. */
const isAlone = (content: HTMLElement, pictures: Element[]): boolean =>
  pictures.length === 1 && content.querySelectorAll(MEDIA).length === 1 && !content.innerText.trim();

/** A picture with a page for itself is drawn in the middle of its box, which has no need to be as small as the drawing. */
function fitToPage(picture: HTMLElement, room: Size): void {
  const box = firstBox(picture);
  if (isLarger(box, room)) setSize(picture, smallest(box, room));
}

/**
 * Makes pictures, tables and preformatted text that do not fit in a page, in spite of the default styles, because the book
 * gives them a size. Reads and writes are never mixed: each step costs one layout, and only if there is something to change.
 */
export class Fitter {
  private room?: Size;
  private isPending = false;
  private isStale = false;

  constructor(private content: HTMLElement) {}

  setRoom(room?: Size): void {
    if (room?.width !== this.room?.width || room?.height !== this.room?.height) this.isStale = true;
    this.room = room;
    this.isPending = true;
  }

  /** There may be something new. */
  invalidate(): void {
    this.isPending = true;
  }

  /** What has been fitted may need another size. */
  reset(): void {
    this.isPending = this.isStale = true;
  }

  /** To be run right before the content is measured, which needs the same layout. */
  fit(): void {
    const { content, room, isPending } = this;
    if (this.isStale) content.querySelectorAll(`[${FIT}]`).forEach(forgetFit);
    this.isPending = this.isStale = false;
    if (!room || !isPending) return;
    const pictures = uncheckedIn(content, MEDIA);
    const isPaginated = room.height < Infinity;
    if (isPaginated && isAlone(content, pictures)) fitToPage(pictures[0], room);
    else fitPictures(pictures, room);
    fitTables(uncheckedIn(content, "table"), room);
    wrapText(uncheckedIn(content, "pre"), room);
    if (isPaginated) fitFigures(content, (picture, box) => resize(picture, box, room));
  }
}

/** For what has another size since it was looked at. */
export const forgetFit = (element: Element): void => element.removeAttribute(FIT);

const uncheckedIn = (content: Element, selector: string): HTMLElement[] =>
  [...content.querySelectorAll<HTMLElement>(selector)].filter((element) => !element.hasAttribute(FIT));

function fitPictures(elements: HTMLElement[], room: Size): void {
  const pictures = elements.map((picture) => ({ picture, box: firstBox(picture) }));
  const large = pictures.filter(({ box }) => isLarger(box, room));
  const distorted = pictures.filter(({ picture, box }) => !isLarger(box, room) && isDistorted(picture, box));
  large.forEach(({ picture, box }) => resize(picture, box, room));
  distorted.forEach(({ picture }) => mark(picture, FREE));
  // Those that the book gives a larger size have been squeezed; the others are as the book wants them
  const squeezed = distorted.filter(({ picture, box }) => isLarger(firstBox(picture), box));
  distorted.forEach(({ picture }) => mark(picture, UNCHANGED));
  squeezed.forEach(({ picture, box }) => resize(picture, box, room));
}

/** Words are only cut in the tables that are too wide with the smallest text. */
function fitTables(tables: HTMLElement[], room: Size): void {
  let wide = wideTables(tables, room);
  const minimum = new Map(wide.map(({ table, fontSize }) => [table, fontSize * SMALLEST_TEXT]));
  for (let times = 0; times < TIMES_REDUCED; times++) {
    wide.forEach(({ table, ratio, fontSize }) => {
      table.style.setProperty(FONT_SIZE, `${Math.max(minimum.get(table)!, fontSize * ratio * FOR_BORDERS)}px`);
      mark(table, REDUCED);
    });
    wide = wideTables(wide.map(({ table }) => table), room);
  }
  wide.forEach(({ table }) => mark(table, BROKEN));
}

const wideTables = (tables: HTMLElement[], room: Size) =>
  tables
    .map((table) => ({ table, ratio: widthRatio(table, room), fontSize: parseFloat(getComputedStyle(table).fontSize) }))
    .filter(({ ratio }) => ratio < 1);

function wrapText(texts: HTMLElement[], room: Size): void {
  texts
    .filter((text) => widthRatio(text, room) < 1 || firstBox(text).height > room.height + ROUNDING)
    .forEach((text) => mark(text, WRAPPED));
}
