import type { Location, Truth, Visit } from "./types";

/** What identifies a page, without the CFIs. */
export function place(location: Location | null) {
  if (!location?.start) return String(location?.error ?? location);
  const { start, end, atStart, atEnd } = location;
  return `${start.index} ${start.displayed.page}-${end.displayed.page}/${start.displayed.total}${atStart ? " start" : ""}${atEnd ? " end" : ""}`;
}

function distance(value: number | null, low: number, high: number) {
  if (value === null) return Infinity;
  return Math.max(0, low - value, value - high);
}

/** How many characters the CFIs of a page are from its first and last word. A word split by a page break may count. */
export function cfiError(truth: Truth) {
  if (!truth.text) return { start: truth.startsAtPicture ? 0 : Infinity, end: truth.endsAtPicture ? 0 : Infinity };
  return {
    start: truth.startsAtBreak ? 0 : distance(truth.start, truth.first, truth.first + truth.firstLength),
    end: truth.endsAtBreak ? 0 : distance(truth.end, truth.last - truth.lastLength, truth.last),
  };
}

export function hasWrongCfis({ truth }: Visit) {
  if (!truth.text) return false;
  const { start, end } = cfiError(truth);
  return start > 0 || end > 0;
}

export const pageText = (visit: Visit) => visit.pieces?.map((piece) => piece.text).join(" ");

export function byChapter(visits: Visit[]) {
  const chapters = new Map<number, Visit[]>();
  for (const visit of visits) {
    const index = visit.location?.start?.index;
    if (index !== undefined) chapters.set(index, [...(chapters.get(index) ?? []), visit]);
  }
  return chapters;
}
