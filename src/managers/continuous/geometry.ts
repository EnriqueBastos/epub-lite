import type { IframeView } from "../../views/iframe";
import type { DefaultViewManager } from "../default";
import type { Offset } from "../helpers/pager";
import type { Way } from "../helpers/spreads";

const hasSpreads = ({ isPaginated, isVertical }: DefaultViewManager): boolean => isPaginated && !isVertical;

/** A pixel more is still in the same page. */
const ROUNDING = 1;
const ALIGNED = 0.01;

export function screenLength(manager: DefaultViewManager): number {
  const { width, height } = manager.bounds();
  return manager.isVertical ? height : width;
}

export const pageLength = (manager: DefaultViewManager): number =>
  hasSpreads(manager) ? manager.layout.pageWidth : manager.layout.height;

export const turnLength = (manager: DefaultViewManager): number =>
  pageLength(manager) * (hasSpreads(manager) ? manager.layout.divisor : 1);

/** From the start of the screen to the start of a view. */
export function startOf(manager: DefaultViewManager, view: IframeView): number {
  const screen = manager.bounds();
  const place = view.position();
  if (manager.isVertical) return place.top - screen.top;
  return manager.isRightToLeft ? screen.right - place.right : place.left - screen.left;
}

export const endOf = (manager: DefaultViewManager, view: IframeView): number => startOf(manager, view) + manager.viewLength(view);

/** What is loaded after the end of the screen, or before its start. */
export function lengthBeyond(manager: DefaultViewManager, way: Way): number {
  const { views } = manager;
  if (way < 0) return -startOf(manager, views.first());
  return endOf(manager, views.last()) - screenLength(manager);
}

export function advance(manager: DefaultViewManager, length: number): void {
  if (manager.isVertical) manager.scrollBy(0, length, true);
  else manager.scrollBy(length, 0, true);
}

/** Makes a change that moves a view, and puts the view back where it was on the screen. */
export function keepStill(manager: DefaultViewManager, view: IframeView, change: () => void): void {
  const start = startOf(manager, view);
  change();
  advance(manager, startOf(manager, view) - start);
}

/** From the start of a view to a point of it. */
export function lengthTo(manager: DefaultViewManager, view: IframeView, { left, top }: Offset): number {
  if (manager.isVertical) return top;
  // Right to left, `left` is the end of the word: a bit further is still in its page
  return manager.isRightToLeft ? view.width() - left - 2 * ROUNDING : left;
}

const startOfPart = (length: number, part: number): number => Math.floor((length + ROUNDING) / part) * part;

/** How far the text is from the start of a page, to add it to the next move for the error not to grow. */
export function misalignment(manager: DefaultViewManager): number {
  const page = pageLength(manager);
  const position = lengthBeyond(manager, -1);
  return manager.isPaginated ? Math.round(position / page) * page - position : 0;
}

export function isBetweenPages(manager: DefaultViewManager): boolean {
  return Math.abs(misalignment(manager)) > pageLength(manager) * ALIGNED;
}

/** Chapters can start at the right side: the spread on screen is not always one of those counted from their start. */
export function isPageShown(manager: DefaultViewManager, view: IframeView, length: number): boolean {
  if (!manager.isPaginated) return false;
  const page = pageLength(manager);
  const place = (startOf(manager, view) + startOfPart(length, page)) / page;
  const index = Math.round(place);
  return Math.abs(place - index) < ALIGNED && index >= 0 && index * page < turnLength(manager);
}

/** Shows what is at a length of a view. */
export function reveal(manager: DefaultViewManager, view: IframeView, length: number): void {
  advance(manager, startOf(manager, view) + (manager.isPaginated ? startOfPart(length, turnLength(manager)) : length));
}
