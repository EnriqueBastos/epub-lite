import Contents from "../contents";
import type Layout from "../layout";
import type Section from "../section";
import { EVENTS } from "../utils/constants";
import { defer, uniqueId } from "../utils/core";
import { Emitter } from "../utils/emitter";
import { assetsLoaded, loadChapter, sheetsLoaded } from "./loader";
import { ViewMarks, type MarkListener } from "./viewmarks";

export interface ViewSettings {
  ignoreClass?: string;
  axis?: string;
  direction?: string;
  flow?: string;
  layout?: Layout;
  width?: number;
  height?: number;
  forceEvenPages?: boolean;
  /** Pages of blank space before the view: `true` is one, to show it on the second side of a spread. */
  forceRight?: boolean | number;
  /** Side of the spread, for the two pages of a fixed layout to touch. */
  side?: "left" | "right";
  allowScriptedContent?: boolean;
  allowPopups?: boolean;
  /** Runs once per document, before it is measured. */
  onContents?: (contents: Contents, view: IframeView) => unknown;
}

export interface ViewSize {
  width: number;
  height: number;
  widthDelta: number;
  heightDelta: number;
}

type Request = (url: string) => Promise<any>;

const PAGE_TOLERANCE = 0.01;
const pagesIn = (length: number, pageLength: number): number => Math.max(1, Math.ceil(length / pageLength - PAGE_TOLERANCE));

/** One chapter in an iframe as large as its content. */
export class IframeView extends Emitter {
  settings: ViewSettings;
  id = uniqueId("epubjs-view-");
  section: Section;
  index: number;
  element: HTMLElement;
  iframe?: HTMLIFrameElement;
  window?: Window;
  document?: Document;
  contents?: Contents;
  layout: Layout;
  writingMode = "";
  displayed = false;

  private currentSize = { width: 0, height: 0 };
  private isParked = false;
  private marks = new ViewMarks(this);
  private displaying?: Promise<this>;
  private gone = defer();

  constructor(section: Section, options: ViewSettings = {}) {
    super();
    this.settings = { ...options };
    this.section = section;
    this.index = section.index;
    this.layout = options.layout!;
    this.element = this.container(options.axis);
  }

  container(axis?: string): HTMLElement {
    const element = document.createElement("div");
    element.className = "epub-view";
    element.setAttribute("ref", String(this.index));
    element.style.cssText = `width:0;height:0;overflow:hidden;position:relative;display:block;visibility:hidden;flex:${flexFor(axis)}`;
    return element;
  }

  create(): HTMLIFrameElement {
    if (this.iframe) return this.iframe;
    const { width, height } = this.layout;
    const iframe = (this.iframe = document.createElement("iframe"));
    iframe.id = this.id;
    iframe.setAttribute("scrolling", "no");
    iframe.setAttribute("sandbox", sandboxFor(this.settings));
    iframe.style.cssText = `border:none;overflow:hidden;width:${width}px;height:${height}px`;
    return iframe;
  }

  /** Loads the chapter and lays it out; it stays invisible until `show`. */
  display(request?: Request): Promise<this> {
    return (this.displaying ??= this.render(request).then(() => {
      if (this.contents) this.markDisplayed();
      return this;
    }));
  }

  private markDisplayed(): void {
    this.displayed = true;
    this.emit(EVENTS.VIEWS.DISPLAYED, this);
    this.onDisplayed(this);
  }

  async render(request?: Request): Promise<void> {
    const { gone } = this;
    try {
      await Promise.race([this.load(request), gone.promise]);
    } catch (error) {
      this.emit(EVENTS.VIEWS.LOAD_ERROR, error);
      throw error;
    }
    if (gone !== this.gone) return;
    this.fitImage();
    this.expand();
    this.emit(EVENTS.VIEWS.RENDERED, this.section);
  }

  private async load(request?: Request): Promise<void> {
    const { gone } = this;
    const iframe = this.create();
    const html = (await this.section.render(request as any)) as string;
    if (gone !== this.gone) return;
    const { complete } = await loadChapter(iframe, this.element, html);
    if (gone !== this.gone) return;
    await sheetsLoaded(iframe.contentDocument!, complete);
    if (gone !== this.gone) return;
    const contents = this.attach();
    await this.settings.onContents?.(contents, this);
    if (gone !== this.gone) return;
    await sheetsLoaded(contents.document, complete);
    await assetsLoaded(contents.document, complete);
  }

  private attach(): Contents {
    this.window = this.iframe!.contentWindow!;
    const doc = (this.document = this.iframe!.contentDocument!);
    const contents = (this.contents = new Contents(doc, doc.body, this.section.cfiBase, this.section.index));
    setCanonicalUrl(doc, this.section.canonical);
    contents.on(EVENTS.CONTENTS.EXPAND, () => this.onContentsMoved());
    contents.on(EVENTS.CONTENTS.RESIZE, () => this.onContentsMoved());
    this.format();
    return contents;
  }

  private onContentsMoved(): void {
    if (!this.displayed) return;
    this.fitImage();
    this.reflow();
  }

  private format(): void {
    const { contents, settings } = this;
    if (!contents) return;
    const mode = contents.writingMode();
    // Lines run along one axis and pages (or the scroll) along the other
    const axis = mode.startsWith("vertical") === this.isPaginated ? "vertical" : "horizontal";
    this.setWritingMode(mode);
    this.setAxis(axis);
    this.layout.format(contents, settings.side ? { properties: [`page-spread-${settings.side}`] } : this.section, axis);
  }

  /** The size of a fixed page may be the one of its image, only known when it has loaded. */
  private fitImage(): void {
    if (this.isFixed) this.format();
  }

  private get isFixed(): boolean {
    return this.layout.name === "pre-paginated";
  }

  private get isPaginated(): boolean {
    return this.settings.flow !== "scrolled";
  }

  /** Fits the iframe to its content. */
  expand(): void {
    if (!this.contents) return;
    if (this.isFixed) this.element.style.marginInlineStart = `${Number(this.settings.forceRight ?? 0) * this.layout.columnWidth}px`;
    const { width, height } = this.contentSize();
    if (width !== this.width() || height !== this.height()) this.reframe(width, height);
  }

  /** The text has moved, even if it takes the same room. */
  reflow(): void {
    const { currentSize } = this;
    this.expand();
    if (this.contents && currentSize === this.currentSize) this.resized({ ...currentSize, widthDelta: 0, heightDelta: 0 });
  }

  private contentSize(): { width: number; height: number } {
    const { layout, settings, isPaginated } = this;
    const { width, height, columnWidth } = layout;
    if (this.isFixed) return { width: columnWidth, height };
    if (settings.axis === "horizontal") return { width: this.contentWidth(), height };
    const textHeight = this.contents!.textHeight();
    return { width, height: isPaginated ? pagesIn(textHeight, height) * height : textHeight };
  }

  private contentWidth(): number {
    const { pageWidth, divisor } = this.layout;
    const textWidth = this.contents!.textWidth();
    if (!this.isPaginated) return textWidth;
    const pages = pagesIn(textWidth, pageWidth);
    const isLastSpreadHalfEmpty = this.settings.forceEvenPages && divisor > 1 && pages % 2;
    return (isLastSpreadHalfEmpty ? pages + 1 : pages) * pageWidth;
  }

  reframe(width: number, height: number): void {
    const { style } = this.iframe!;
    const delta = { widthDelta: width - this.width(), heightDelta: height - this.height() };
    this.currentSize = { width, height };
    style.width = `${width}px`;
    style.height = `${height}px`;
    this.takeRoom();
    this.resized({ width, height, ...delta });
  }

  private resized(size: ViewSize): void {
    this.marks.update();
    this.onResize(this, size);
    this.emit(EVENTS.VIEWS.RESIZED, size);
  }

  /** A parked view is laid out in full but takes no room: it can wait next to the page being read. */
  park(isParked: boolean): void {
    this.isParked = isParked;
    this.takeRoom();
  }

  private takeRoom(): void {
    const { style } = this.element;
    const { width, height } = this.isParked ? { width: 0, height: 0 } : this.currentSize;
    style.position = this.isParked ? "absolute" : "relative";
    style.width = `${width}px`;
    style.height = `${height}px`;
  }

  size(width?: number, height?: number): void {
    if (width) this.settings.width = width;
    if (height) this.settings.height = height;
    if (this.displayed) this.expand();
  }

  setLayout(layout: Layout): void {
    this.layout = this.settings.layout = layout;
    if (!this.displayed) return;
    this.format();
    this.reflow();
  }

  setAxis(axis: string): void {
    this.settings.axis = axis;
    this.element.style.flex = flexFor(axis);
    this.emit(EVENTS.VIEWS.AXIS, axis);
  }

  setWritingMode(mode: string): void {
    if (mode === this.writingMode) return;
    this.writingMode = mode;
    this.emit(EVENTS.VIEWS.WRITING_MODE, mode);
  }

  show(): void {
    this.element.style.visibility = "visible";
    this.emit(EVENTS.VIEWS.SHOWN, this);
  }

  hide(): void {
    this.element.style.visibility = "hidden";
    this.emit(EVENTS.VIEWS.HIDDEN, this);
  }

  offset(): { top: number; left: number } {
    return { top: this.element.offsetTop, left: this.element.offsetLeft };
  }

  width(): number {
    return this.currentSize.width;
  }

  height(): number {
    return this.currentSize.height;
  }

  position(): DOMRect {
    return this.element.getBoundingClientRect();
  }

  bounds(): DOMRect {
    return this.position();
  }

  /** Position of a CFI or `#id` within the chapter. */
  locationOf(target: string): { left: number; top: number } {
    return this.contents!.locationOf(target, this.settings.ignoreClass);
  }

  /** To be replaced by the manager. */
  onDisplayed(_view: IframeView): void {}

  /** To be replaced by the manager. */
  onResize(_view: IframeView, _size: ViewSize): void {}

  highlight(cfiRange: string, data?: Record<string, any>, listener?: MarkListener, className?: string, styles?: Record<string, string>): any {
    return this.marks.add("highlight", cfiRange, { data, listener, className, styles });
  }

  underline(cfiRange: string, data?: Record<string, any>, listener?: MarkListener, className?: string, styles?: Record<string, string>): any {
    return this.marks.add("underline", cfiRange, { data, listener, className, styles });
  }

  mark(cfiRange: string, data?: Record<string, any>, listener?: MarkListener): any {
    return this.marks.add("mark", cfiRange, { data, listener });
  }

  unhighlight(cfiRange: string): void {
    this.marks.remove("highlight", cfiRange);
  }

  ununderline(cfiRange: string): void {
    this.marks.remove("underline", cfiRange);
  }

  unmark(cfiRange: string): void {
    this.marks.remove("mark", cfiRange);
  }

  /** Unloads the chapter. The element keeps its size and the view can be displayed again. */
  destroy(): void {
    const { gone } = this;
    this.gone = defer();
    gone.resolve();
    this.marks.destroy();
    this.contents?.destroy();
    this.iframe?.remove();
    this.contents = this.iframe = this.document = this.window = this.displaying = undefined;
    this.displayed = false;
  }
}

const flexFor = (axis?: string): string => (axis === "horizontal" ? "none" : "initial");

function sandboxFor({ allowScriptedContent, allowPopups }: ViewSettings): string {
  return `allow-same-origin${allowScriptedContent ? " allow-scripts" : ""}${allowPopups ? " allow-popups" : ""}`;
}

function setCanonicalUrl(doc: Document, url: string): void {
  const link = doc.querySelector("link[rel='canonical']") ?? doc.head.appendChild(doc.createElement("link"));
  link.setAttribute("rel", "canonical");
  link.setAttribute("href", url);
}

export default IframeView;
