import { lineBoxes, type Box } from "./lines";
import { createSvg, setAttributes } from "./svg";

const isInside = (box: Box, x: number, y: number): boolean => box.left <= x && box.right > x && box.top <= y && box.bottom > y;

const toDataAttribute = (key: string): string => "data-" + key.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase());

export class Mark {
  element: SVGGElement | null = null;
  container?: Element;
  boxes: Box[] = [];

  bind(element: SVGGElement, container: Element): void {
    this.element = element;
    this.container = container;
  }

  unbind(): SVGGElement | null {
    const { element } = this;
    this.element = null;
    return element;
  }

  /** Reads the layout. Apart from `draw`, so that a pane reads all its marks before writing any. */
  measure(): void {}

  draw(): void {}

  render(): void {
    this.measure();
    this.draw();
  }

  contains(x: number, y: number): boolean {
    return this.boxes.some((box) => isInside(box, x, y));
  }

  dispatchEvent(event: Event): void {
    this.element?.dispatchEvent(event);
  }

  getBoundingClientRect(): DOMRect {
    return this.element!.getBoundingClientRect();
  }

  getClientRects(): DOMRect[] {
    return [...this.element!.children].map((child) => child.getBoundingClientRect());
  }
}

export class Highlight extends Mark {
  private drawn = "";

  constructor(
    public range: Range,
    public className = "",
    public data: Record<string, any> = {},
    public attributes: Record<string, any> = {},
  ) {
    super();
  }

  override bind(element: SVGGElement, container: Element): void {
    super.bind(element, container);
    for (const key in this.data) element.setAttribute(toDataAttribute(key), String(this.data[key]));
    setAttributes(element, this.attributes);
    if (this.className) element.setAttribute("class", this.className);
  }

  override measure(): void {
    this.boxes = lineBoxes(this.range);
  }

  override draw(): void {
    const key = JSON.stringify(this.boxes);
    if (key === this.drawn) return;
    this.drawn = key;
    this.element?.replaceChildren(...this.boxes.flatMap((box) => this.shapes(box)));
  }

  protected shapes({ left, top, right, bottom }: Box): SVGElement[] {
    return [createSvg("rect", { x: left, y: top, width: right - left, height: bottom - top })];
  }
}

export class Underline extends Highlight {
  protected override shapes(box: Box): SVGElement[] {
    const [area] = super.shapes(box);
    setAttributes(area, { fill: "none", stroke: "none" });
    const y = box.bottom - 1;
    return [area, createSvg("line", { x1: box.left, x2: box.right, y1: y, y2: y, "stroke-width": 1, "stroke-linecap": "square" })];
  }
}
