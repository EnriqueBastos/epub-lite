import { Highlight, Pane, Underline } from "../marks";
import { EVENTS } from "../utils/constants";
import type { IframeView } from "./iframe";

export type MarkListener = (event: Event) => void;
type MarkType = "highlight" | "underline" | "mark";

export interface MarkOptions {
  data?: Record<string, any>;
  listener?: MarkListener;
  className?: string;
  styles?: Record<string, string>;
}

interface Drawing {
  element: Element;
  /** What `highlight`, `underline` and `mark` give back. */
  result: any;
  remove: () => void;
}

const HIGHLIGHT_STYLES = { fill: "yellow", "fill-opacity": "0.3", "mix-blend-mode": "multiply" };
const UNDERLINE_STYLES = { stroke: "black", "stroke-opacity": "0.3", "mix-blend-mode": "multiply" };

/** The highlights, underlines and marks of a view, drawn over its iframe. */
export class ViewMarks {
  private pane?: Pane;
  private drawings = new Map<string, Drawing>();
  private links = new Map<HTMLElement, Range>();

  constructor(private view: IframeView) {}

  /** What was drawn there with the same type is drawn again: twice would leave one that cannot be removed. */
  add(type: MarkType, cfiRange: string, options: MarkOptions): any {
    const range = this.view.contents?.range(cfiRange);
    if (!range) return;
    this.remove(type, cfiRange);
    const { data = {}, listener } = options;
    data.epubcfi = cfiRange;
    const drawing = type === "mark" ? this.placeLink(range, data) : this.draw(type, range, { ...options, data });
    drawing.element.addEventListener("click", () => this.view.emit(EVENTS.VIEWS.MARK_CLICKED, cfiRange, data));
    if (listener) drawing.element.addEventListener("click", listener);
    this.drawings.set(type + cfiRange, drawing);
    return drawing.result;
  }

  remove(type: MarkType, cfiRange: string): void {
    this.drawings.get(type + cfiRange)?.remove();
    this.drawings.delete(type + cfiRange);
  }

  /** The text has moved. */
  update(): void {
    this.pane?.render();
    this.links.forEach((_range, link) => this.position(link));
  }

  destroy(): void {
    this.links.forEach((_range, link) => link.remove());
    this.links.clear();
    this.drawings.clear();
    this.pane?.destroy();
    this.pane = undefined;
  }

  private draw(type: MarkType, range: Range, { data = {}, className, styles }: MarkOptions): Drawing {
    const isHighlight = type === "highlight";
    const name = className ?? (isHighlight ? "epubjs-hl" : "epubjs-ul");
    const attributes = { ...(isHighlight ? HIGHLIGHT_STYLES : UNDERLINE_STYLES), ...styles };
    const pane = (this.pane ??= new Pane(this.view.iframe!, this.view.element));
    const mark = pane.addMark(new (isHighlight ? Highlight : Underline)(range, name, data, attributes));
    const element = mark.element!;
    element.setAttribute("ref", name);
    return { element, result: mark, remove: () => pane.removeMark(mark) };
  }

  /** At the side of the page. The result is the element of the chapter that is marked. */
  private placeLink(range: Range, data: Record<string, any>): Drawing {
    const element = document.createElement("a");
    element.setAttribute("ref", "epubjs-mk");
    element.style.position = "absolute";
    Object.assign(element.dataset, data);
    const result = elementOf(range);
    this.links.set(element, range.collapsed ? contentsOf(result) : range);
    this.position(element);
    this.view.element.appendChild(element);
    return { element, result, remove: () => this.removeLink(element) };
  }

  private removeLink(link: HTMLElement): void {
    this.links.delete(link);
    link.remove();
  }

  private position(link: HTMLElement): void {
    const { top, right } = this.pageEdge(this.links.get(link)!);
    link.style.top = `${top}px`;
    link.style.left = `${right}px`;
  }

  /** The right edge of the page where the text starts: it may go on in the next column. */
  private pageEdge(range: Range): { top: number; right: number } {
    const { layout, settings } = this.view;
    const rects = [...range.getClientRects()];
    if (layout.name === "pre-paginated" || settings.axis !== "horizontal" || !rects.length) return range.getBoundingClientRect();
    const { left, top } = rects.reduce((first, rect) => (rect.left < first.left ? rect : first));
    return { top, right: Math.ceil(left / layout.pageWidth) * layout.pageWidth - layout.gap / 2 };
  }
}

function elementOf({ commonAncestorContainer: container }: Range): Node {
  return container.nodeType === Node.ELEMENT_NODE ? container : container.parentNode!;
}

function contentsOf(node: Node): Range {
  const range = node.ownerDocument!.createRange();
  range.selectNodeContents(node);
  return range;
}
