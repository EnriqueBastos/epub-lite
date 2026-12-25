import type { IframeView } from "../../views/iframe";
import type { DefaultViewManager } from "../default";
import type { Anchor } from "../helpers/anchor";
import { isPageShown, lengthTo, reveal, screenLength, startOf } from "./geometry";

function lengthToTarget(manager: DefaultViewManager, view: IframeView, target?: string): number | undefined {
  const offset = target ? view.locationOf(target) : undefined;
  // What is not in the document is reported at 0,0
  return offset && (offset.left || offset.top) ? lengthTo(manager, view, offset) : undefined;
}

export function createAnchor(manager: DefaultViewManager, view: IframeView, target?: string): Anchor {
  const hidden = -startOf(manager, view);
  const delta = (lengthToTarget(manager, view, target) ?? Infinity) - hidden;
  const isNear = Math.abs(delta) < screenLength(manager);
  return { index: view.index, ratio: hidden / manager.viewLength(view), ...(isNear && { target, delta }) };
}

export function showAnchor(manager: DefaultViewManager, view: IframeView, { target, ratio, delta = 0 }: Anchor): void {
  const targetLength = lengthToTarget(manager, view, target);
  const hidden = manager.isPaginated ? 0 : delta;
  const length = targetLength === undefined ? (ratio ?? 0) * manager.viewLength(view) : targetLength - hidden;
  // Without a ratio it is a place that was asked for, which goes at the start of the screen
  if (ratio === undefined || !isPageShown(manager, view, length)) reveal(manager, view, length);
}
