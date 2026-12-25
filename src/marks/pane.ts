import type { Mark } from "./mark";
import { createSvg } from "./svg";

type Point = Touch | MouseEvent;
type Input = TouchEvent | MouseEvent;

/** Longest and farthest a touch may go to count as a click. */
const TAP = { time: 500, distance: 10 };
/** How long after a tap the click of the browser may come. */
const LATE_CLICK = 700;
const INPUT = ["mousedown", "mouseup", "click", "touchstart", "touchend"];

const pointOf = (event: Event): Point => (event as TouchEvent).changedTouches?.[0] ?? (event as MouseEvent);

/** Layer over an iframe (or any element) for its marks. It lets clicks through and tells them to the marks below them. */
export class Pane {
  element: SVGSVGElement;
  marks: Mark[] = [];
  private listening = new AbortController();
  private pending = false;
  private touch?: { x: number; y: number; at: number };
  private tappedAt = -Infinity;

  constructor(public target: HTMLElement, public container: Element = document.body) {
    this.element = createSvg("svg", { "pointer-events": "none" });
    this.element.style.cssText = "position:absolute;overflow:visible;width:100%;height:100%";
    container.append(this.element);
    this.place();
    const source = (target as HTMLIFrameElement).contentDocument ?? target;
    for (const type of INPUT) source.addEventListener(type, this.onInput, { passive: true, signal: this.listening.signal });
  }

  /** The mark is drawn when the current task ends, together with any other added in it. */
  addMark<T extends Mark>(mark: T): T {
    const group = createSvg("g");
    this.element.append(group);
    mark.bind(group, this.container);
    this.marks.push(mark);
    if (!this.pending) queueMicrotask(this.renderNew);
    this.pending = true;
    return mark;
  }

  removeMark(mark: Mark): void {
    const index = this.marks.indexOf(mark);
    if (index < 0) return;
    this.marks.splice(index, 1);
    mark.unbind()?.remove();
  }

  /** To be called when the text may have moved. Writes only what changed. */
  render(): void {
    this.place();
    this.renderMarks(this.marks);
  }

  destroy(): void {
    this.listening.abort();
    this.marks = [];
    this.element.remove();
  }

  private renderNew = (): void => {
    this.pending = false;
    this.renderMarks(this.marks.filter((mark) => !mark.boxes.length));
  };

  private renderMarks(marks: Mark[]): void {
    for (const mark of marks) mark.measure();
    for (const mark of marks) mark.draw();
  }

  private place(): void {
    const outer = this.container.getBoundingClientRect();
    const inner = this.target.getBoundingClientRect();
    this.element.style.left = `${inner.left - outer.left}px`;
    this.element.style.top = `${inner.top - outer.top}px`;
  }

  private onInput = (event: Event): void => {
    const input = event as Input;
    if (event.type === "touchstart") this.startTouch(input as TouchEvent);
    else if (event.type !== "touchend") this.onMouse(input as MouseEvent);
    else if (this.isTap(input)) this.onTap(input);
  };

  private startTouch(event: TouchEvent): void {
    const { clientX: x, clientY: y } = pointOf(event);
    this.touch = event.touches.length > 1 ? undefined : { x, y, at: event.timeStamp };
  }

  private isTap(event: Input): boolean {
    const { touch } = this;
    if (!touch || event.timeStamp - touch.at > TAP.time) return false;
    const { clientX, clientY } = pointOf(event);
    return Math.hypot(clientX - touch.x, clientY - touch.y) <= TAP.distance;
  }

  /** iOS does not send a click for text, so a tap is one already; the click that other browsers send later is ignored. */
  private onTap(event: Input): void {
    this.tappedAt = event.timeStamp;
    this.tell("click", event);
  }

  private onMouse(event: MouseEvent): void {
    const isLateClick = event.type === "click" && event.timeStamp - this.tappedAt <= LATE_CLICK;
    if (!isLateClick) this.tell(event.type, event);
  }

  /** Sends the event to the last mark added at that point. */
  private tell(type: string, event: Input): void {
    const { clientX, clientY } = pointOf(event);
    const mark = [...this.marks].reverse().find((item) => item.contains(clientX, clientY));
    mark?.dispatchEvent(mouseEvent(type, event, this.target.getBoundingClientRect()));
  }
}

/** The mark is in the page, not in the chapter: `origin` is where the chapter is in it. */
function mouseEvent(type: string, event: Input, origin: DOMRect): MouseEvent {
  const { clientX, clientY, screenX, screenY } = pointOf(event);
  const { ctrlKey, altKey, shiftKey, metaKey } = event;
  return new MouseEvent(type, {
    cancelable: true, view: window, ctrlKey, altKey, shiftKey, metaKey, screenX, screenY,
    button: (event as MouseEvent).button || 0, clientX: clientX + origin.left, clientY: clientY + origin.top,
  });
}
