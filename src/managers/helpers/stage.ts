import { isNumber, uniqueId } from "../../utils/core";

export type Length = number | string | null | undefined;

export interface StageOptions {
  width?: Length;
  height?: Length;
  axis?: string;
  overflow?: string;
  direction?: string;
}

export interface Size {
  width: number;
  height: number;
}

export interface Box extends Size {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The scrolling box that holds the views, and its size. */
export class Stage {
  settings: StageOptions;
  id = uniqueId("epubjs-container-");
  container: HTMLElement;
  element?: Element;
  /** Nothing to measure: the box is not rendered or has no size yet. */
  hidden = true;
  private observer?: ResizeObserver;
  private frame = 0;
  private listening = new AbortController();
  /** Aborted when the stage is destroyed. */
  signal = this.listening.signal;

  constructor(options: StageOptions = {}) {
    this.settings = { ...options };
    this.container = this.create();
    this.axis(options.axis ?? "vertical");
    if (options.overflow) this.overflow(options.overflow);
    if (options.direction) this.direction(options.direction);
  }

  private create(): HTMLElement {
    const container = document.createElement("div");
    container.id = this.id;
    container.className = "epub-container";
    container.style.cssText = "word-spacing:0;line-height:0;vertical-align:top;position:relative";
    return container;
  }

  attachTo(what: Element | string): Element {
    const element = typeof what === "string" ? document.getElementById(what) : what;
    if (element?.nodeType !== 1) throw new Error("Not an Element");
    element.appendChild(this.container);
    return (this.element = element);
  }

  onResize(callback: () => void): void {
    // Not at once: the changes made in an observer trigger others, which browsers report as an error
    const inNextFrame = () => {
      cancelAnimationFrame(this.frame);
      this.frame = requestAnimationFrame(callback);
    };
    this.listen("resize", inNextFrame);
    if (typeof ResizeObserver === "undefined") return;
    this.observer = new ResizeObserver(inNextFrame);
    this.observer.observe(this.container);
    this.observer.observe(this.element!);
  }

  onOrientationChange(callback: () => void): void {
    this.listen("orientationchange", callback);
  }

  private listen(type: string, callback: () => void): void {
    window.addEventListener(type, callback, { signal: this.signal });
  }

  /** Sets the size if one is given; returns the room for the content. */
  size(width?: Length, height?: Length): Size {
    if (width) this.settings.width = width;
    if (height) this.settings.height = height;
    this.fitContainer();
    return this.contentSize();
  }

  private fitContainer(): void {
    const { container, settings, growsWithContent } = this;
    const { style } = container;
    // With size containment a percentage of a parent without a height gives 0 instead of the height of the content
    style.contain = growsWithContent ? "" : "strict";
    style.width = growsWithContent ? "" : toCss(settings.width);
    style.height = growsWithContent ? "" : toCss(settings.height);
    this.hidden = !container.clientWidth;
    if (!growsWithContent && !this.hidden && !container.clientHeight) style.height = `${windowHeight()}px`;
  }

  // While hidden it is laid out for the window, so that whoever waits for the first page gets it
  private contentSize(): Size {
    const { clientWidth, clientHeight } = this.container;
    const style = getComputedStyle(this.container);
    return {
      width: (clientWidth || window.innerWidth) - paddingOf(style, "Left", "Right"),
      height: ((!this.growsWithContent && clientHeight) || windowHeight()) - paddingOf(style, "Top", "Bottom"),
    };
  }

  /** It is the window that scrolls, and a page is a windowful. */
  private get growsWithContent(): boolean {
    return this.settings.overflow === "visible";
  }

  bounds(): Box {
    const box = this.container.getBoundingClientRect();
    return this.growsWithContent || !box.width || !box.height ? windowBox() : box;
  }

  axis(axis: string): void {
    this.settings.axis = axis;
    this.container.style.display = axis === "horizontal" ? "flex" : "block";
  }

  direction(dir: string): void {
    this.settings.direction = dir;
    this.container.dir = dir;
    this.container.style.direction = dir;
  }

  overflow(overflow: string): void {
    const { style } = this.container;
    this.settings.overflow = overflow;
    style.overflow = overflow;
    if (overflow === "scroll") style[this.settings.axis === "vertical" ? "overflowX" : "overflowY"] = "hidden";
    // Keeps the width of the text from changing when a scroll bar appears
    style.scrollbarGutter = overflow === "auto" ? "stable" : "";
  }

  destroy(): void {
    this.observer?.disconnect();
    cancelAnimationFrame(this.frame);
    this.listening.abort();
    this.container.remove();
  }
}

type Side = "Left" | "Right" | "Top" | "Bottom";

function toCss(length: Length): string {
  if (!length && length !== 0) return "100%";
  return isNumber(length) ? `${length}px` : String(length);
}

const paddingOf = (style: CSSStyleDeclaration, ...sides: Side[]): number =>
  sides.reduce((sum, side) => sum + (parseFloat(style[`padding${side}`]) || 0), 0);

const windowHeight = (): number => window.innerHeight - paddingOf(getComputedStyle(document.body), "Top", "Bottom");

const windowBox = (): Box => {
  const { innerWidth: width, innerHeight: height } = window;
  return { left: 0, top: 0, right: width, bottom: height, width, height };
};

export default Stage;
