import type { IframeView } from "../../views/iframe";
import type { StagedManager } from "../staged";

export interface ViewLocation {
  index: number;
  href: string;
  pages: number[];
  totalPages: number;
  mapping: { start: string; end: string };
  /** Whether the end of the section is on screen. */
  ended?: boolean;
}

interface VisiblePart {
  from: number;
  to: number;
  length: number;
  screenLength: number;
  pageLength: number;
}

/** Part of a page that rounding can add or take. */
const PAGE_TOLERANCE = 0.01;
const END_TOLERANCE = 2;

/** What the part of a view on screen holds. */
export function locateView(manager: StagedManager, view: IframeView): ViewLocation {
  const { index, href, cfiBase } = view.section;
  const part = visiblePart(manager, view);
  const { from, to } = documentRange(manager, part);
  return {
    index,
    href,
    ...pageNumbers(manager, part),
    ended: part.to > part.length - END_TOLERANCE,
    mapping: manager.mapping.page(view.contents!, cfiBase, from, to) as ViewLocation["mapping"],
  };
}

function visiblePart(manager: StagedManager, view: IframeView): VisiblePart {
  const length = manager.viewLength(view);
  const lengths = screenLengths(manager);
  // Whole pixels, as a zoomed screen shows a page a fraction of one away from its place
  const round = manager.isPaginated ? Math.round : Math.floor;
  const start = round(lengthBeforeScreen(manager, view));
  return { ...lengths, length, from: Math.max(0, start), to: Math.min(length, start + lengths.screenLength) };
}

function screenLengths(manager: StagedManager): Pick<VisiblePart, "screenLength" | "pageLength"> {
  const { layout, isVertical, isPaginated } = manager;
  if (!isPaginated) return scrolledLengths(manager);
  if (isVertical) return { screenLength: layout.height, pageLength: layout.height };
  const pagesOnScreen = layout.name === "pre-paginated" ? layout.divisor : 1;
  return { screenLength: layout.delta * pagesOnScreen, pageLength: layout.pageWidth };
}

function scrolledLengths(manager: StagedManager): Pick<VisiblePart, "screenLength" | "pageLength"> {
  const { width, height } = manager.bounds();
  const length = manager.isVertical ? Math.min(height, window.innerHeight) : Math.min(width, window.innerWidth);
  return { screenLength: length, pageLength: length };
}

function lengthBeforeScreen(manager: StagedManager, view: IframeView): number {
  const screen = manager.bounds();
  const position = view.position();
  // The book may be inside something scaled with a transform
  const scale = position.width / view.width() || 1;
  if (manager.isVertical) return (screen.top - position.top) / scale;
  return (manager.isRightToLeft ? position.right - screen.right : screen.left - position.left) / scale;
}

function documentRange(manager: StagedManager, { from, to, length }: VisiblePart): { from: number; to: number } {
  const isMirrored = !manager.isVertical && manager.isRightToLeft;
  return isMirrored ? { from: length - to, to: length - from } : { from, to };
}

function pageNumbers(manager: StagedManager, part: VisiblePart): Pick<ViewLocation, "pages" | "totalPages"> {
  const { layout, isPaginated, isVertical } = manager;
  const totalPages = layout.count(part.length, isPaginated && !isVertical ? undefined : part.pageLength).pages;
  const [first, last] = isPaginated ? pagesOnScreen(part) : screensOnScreen(part, totalPages);
  return { pages: numbersBetween(first, Math.max(first, last)), totalPages };
}

function pagesOnScreen({ from, to, pageLength }: VisiblePart): [number, number] {
  return [Math.floor(from / pageLength + PAGE_TOLERANCE) + 1, Math.ceil(to / pageLength - PAGE_TOLERANCE)];
}

// The way epub.js counts them
function screensOnScreen({ from, screenLength, pageLength }: VisiblePart, totalPages: number): [number, number] {
  const screenAt = (offset: number) => Math.min(Math.ceil(offset / pageLength) + 1, totalPages);
  return [screenAt(from), screenAt(from + screenLength)];
}

const numbersBetween = (first: number, last: number): number[] => Array.from({ length: last - first + 1 }, (_, i) => first + i);
