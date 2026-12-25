import { EVENTS } from "../../utils/constants";
import type { IframeView } from "../../views/iframe";
import type { DefaultViewManager } from "../default";

const LAYER = "epub-snap";
/** Less than this part of a page comes from rounding. */
const ROUNDING = 0.01;

/**
 * Makes a paginated book in a scrolling box stop at whole pages when it is moved with the finger. The browser does it
 * (scroll snap), so the options that epub.js had for the animation are not needed. An iframe has no places to stop in it:
 * each view gets an empty element per page over it.
 */
export class Snap {
  constructor(private manager: DefaultViewManager) {
    const { style } = manager.container;
    style.scrollSnapType = "x mandatory";
    // The pages are turned, not scrolled: a scroll bar would be of no use
    style.setProperty("scrollbar-width", "none");
    manager.on(EVENTS.MANAGERS.ADDED, this.update);
    manager.on(EVENTS.MANAGERS.RESIZE, this.update);
    this.update();
  }

  update = (): void => {
    const { pageWidth, divisor } = this.manager.layout;
    this.manager.views.forEach((view) => addPages(view, pageWidth * divisor));
  };

  destroy(): void {
    const { container } = this.manager;
    container.style.scrollSnapType = "";
    container.style.removeProperty("scrollbar-width");
    this.manager.off(EVENTS.MANAGERS.ADDED, this.update);
    this.manager.off(EVENTS.MANAGERS.RESIZE, this.update);
    container.querySelectorAll(`.${LAYER}`).forEach((layer) => layer.remove());
  }
}

function addPages(view: IframeView, width: number): void {
  const count = Math.max(1, Math.ceil(view.width() / width - ROUNDING));
  const key = `${count}x${width}`;
  const previous = view.element.querySelector<HTMLElement>(`:scope > .${LAYER}`);
  if (previous?.dataset.pages === key) return;
  previous?.remove();
  const layer = createBox("inset:0;pointer-events:none;visibility:hidden");
  layer.className = LAYER;
  layer.dataset.pages = key;
  for (let page = 0; page < count; page++) {
    layer.append(createBox(`top:0;height:1px;width:${width}px;inset-inline-start:${page * width}px;scroll-snap-align:start;scroll-snap-stop:always`));
  }
  // The box of the view would be the one to snap otherwise
  view.element.style.overflow = "visible";
  view.element.append(layer);
}

function createBox(style: string): HTMLElement {
  const box = document.createElement("div");
  box.style.cssText = `position:absolute;${style}`;
  return box;
}

export default Snap;
