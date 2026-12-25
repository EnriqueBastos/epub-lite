import type { IframeView } from "../../views/iframe";
import type { DefaultViewManager } from "../default";
import type { Offset } from "./pager";

/** Where the reader is, for the same text to be shown after a reflow. */
export interface Anchor {
  index: number;
  target?: string;
  /** Scrolled: distance from the target to the edge of the screen. */
  delta?: number;
  /** For a page without text to hold on to. */
  ratio?: number;
}

/** From the right edge, where the first of the lines that go from right to left is. */
const VERTICAL_LINE_ROOM = 48;

export function createAnchor(manager: DefaultViewManager, view: IframeView, target?: string): Anchor {
  const offset = offsetOf(view, target);
  const { isNear, ...place } = manager.isPaginated ? pagedPlace(manager, view, offset) : scrolledPlace(manager, view, offset);
  return { index: view.index, target: isNear ? target : undefined, ...place };
}

export function showAnchor(manager: DefaultViewManager, view: IframeView, { target, ratio = 0, delta }: Anchor): void {
  const { isPaginated, pager } = manager;
  const offset = offsetOf(view, target);
  if (offset && isPaginated) pager.show(pager.pageAt(offset, view.width()));
  else if (offset) scrollWithin(manager, view, lengthAt(manager, offset) - (delta ?? firstLineRoom(manager)));
  else if (isPaginated) pager.show(Math.round(ratio * pager.count));
  else if (ratio) scrollWithin(manager, view, ratio * manager.viewLength(view));
  else manager.scrollToStart();
}

/** Leaves at the edge of the screen what is at that length of the view. */
export function scrollWithin(manager: DefaultViewManager, view: IframeView, length: number): void {
  const { scrollLeft, scrollTop } = manager.scroller;
  const distance = length - hiddenLength(manager, view);
  if (manager.isVertical) manager.scrollTo(scrollLeft, scrollTop + distance, true);
  else manager.scrollTo(scrollLeft + distance, scrollTop, true);
}

type Place = Pick<Anchor, "ratio" | "delta"> & { isNear: boolean };

function pagedPlace({ pager }: DefaultViewManager, view: IframeView, offset?: Offset): Place {
  const page = pager.current;
  return { ratio: page / pager.count, isNear: !!offset && pager.pageAt(offset, view.width()) === page };
}

function scrolledPlace(manager: DefaultViewManager, view: IframeView, offset?: Offset): Place {
  const { isVertical, layout } = manager;
  const hidden = hiddenLength(manager, view);
  const delta = offset ? lengthAt(manager, offset) - hidden : Infinity;
  return { ratio: hidden / manager.viewLength(view), delta, isNear: Math.abs(delta) < (isVertical ? layout.height : layout.width) };
}

function firstLineRoom({ isVertical, writingMode, layout }: DefaultViewManager): number {
  return isVertical || writingMode === "vertical-lr" ? 0 : layout.width - VERTICAL_LINE_ROOM;
}

function offsetOf(view: IframeView, target?: string): Offset | undefined {
  const offset = target ? view.locationOf(target) : undefined;
  // What is not in the document is reported at 0,0
  return offset && (offset.left || offset.top) ? offset : undefined;
}

export const lengthAt = ({ isVertical }: DefaultViewManager, { left, top }: Offset): number => (isVertical ? top : left);

function hiddenLength(manager: DefaultViewManager, view: IframeView): number {
  return lengthAt(manager, manager.bounds()) - lengthAt(manager, view.position());
}
