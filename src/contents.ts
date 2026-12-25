import { BodyStyles } from "./contents/bodystyles";
import { MEDIA, textBox, widthOf, type Size } from "./contents/boxes";
import { onLink, onLoaded, onResized, onSelected } from "./contents/events";
import { Fitter, forgetFit } from "./contents/fit";
import { columnStyles, fixedPageSize, fixedStyles, scrolledStyles } from "./contents/pages";
import { boxAt, rangeOfHash } from "./contents/places";
import { publish, readingSystem, type ReadingSystem } from "./contents/readingsystem";
import { addLink, loadInHead, removeInserted, styleElement, toCss, type StyleRules } from "./contents/stylesheets";
import { readViewport, writeViewport, type Viewport, type ViewportSettings } from "./contents/viewport";
import { EpubCFI } from "./epubcfi";
import { Mapping, type CfiPair, type MappingLayout } from "./mapping";
import { DOM_EVENTS, EVENTS, VERSION } from "./utils/constants";
import { isNumber } from "./utils/core";
import { Emitter } from "./utils/emitter";

export type { StyleRules } from "./contents/stylesheets";
export type { ViewportSettings } from "./contents/viewport";

type Length = string | number;
type Value = string | number | null | undefined;

const PAGE_VIEWPORT: ViewportSettings = { scale: 1, scalable: "no" };
const INSERTED = "epubjs-inserted-";

/**
 * The document of one chapter: styles, sizes, events and CFIs.
 *
 * Events: `resize` ({ width, height }) when the size of the content changed, `expand` when something finished loading
 * and the layout may have moved, `selected` (cfi), `selectedRange` (range), `linkClicked` (href) and the ones in
 * DOM_EVENTS. At most one of `resize` and `expand` is emitted per frame.
 */
export class Contents extends Emitter {
  epubcfi = new EpubCFI();
  document: Document;
  documentElement: HTMLElement;
  content: HTMLElement;
  window: Window & typeof globalThis;
  active = true;

  private _size: Size = { width: 0, height: 0 };
  private system!: ReadingSystem;
  private fitter: Fitter;
  private listening = new AbortController();
  private frame = 0;
  private hasLoaded = false;
  private styles: BodyStyles;

  constructor(doc: Document, content?: Element | null, public cfiBase = "", public sectionIndex = 0) {
    super();
    this.document = doc;
    this.documentElement = doc.documentElement;
    this.content = (content as HTMLElement) || doc.body;
    this.window = doc.defaultView as Window & typeof globalThis;
    this.fitter = new Fitter(this.content);
    this.styles = new BodyStyles(this.content.style);
    this.epubReadingSystem("epub.js", VERSION);
    this.listen();
  }

  static get listenedEvents(): readonly string[] {
    return DOM_EVENTS;
  }

  /** Gets or sets the width of the content. */
  width(width?: Length): number {
    return this.dimension("width", width);
  }

  height(height?: Length): number {
    return this.dimension("height", height);
  }

  contentWidth(width?: Length): number {
    return this.width(width);
  }

  contentHeight(height?: Length): number {
    return this.height(height);
  }

  private dimension(name: "width" | "height", value?: Length): number {
    if (value) this.setStyles({ [name]: isNumber(value) ? `${value}px` : value });
    return parseInt(this.computed()[name]);
  }

  private computed(element: Element = this.content): CSSStyleDeclaration {
    return this.window.getComputedStyle(element);
  }

  /** Space the content takes up to its last column. */
  textWidth(): number {
    this.fitter.fit();
    return Math.round(widthOf(this.content, this.computed()));
  }

  textHeight(): number {
    this.fitter.fit();
    return Math.round(textBox(this.content).bottom);
  }

  scrollWidth(): number {
    return this.documentElement.scrollWidth;
  }

  scrollHeight(): number {
    return this.documentElement.scrollHeight;
  }

  overflow(overflow?: string): string {
    return this.rootStyle("overflow", overflow);
  }

  overflowX(overflow?: string): string {
    return this.rootStyle("overflow-x", overflow);
  }

  overflowY(overflow?: string): string {
    return this.rootStyle("overflow-y", overflow);
  }

  writingMode(mode?: string): string {
    return this.rootStyle("writing-mode", mode);
  }

  private rootStyle(name: string, value?: string): string {
    if (value) this.documentElement.style.setProperty(name, value);
    return this.computed(this.documentElement).getPropertyValue(name);
  }

  direction(dir = ""): void {
    this.documentElement.style.direction = dir;
  }

  /** Sets a style of the content, or removes it if there is no value. */
  css(property: string, value?: Value, priority?: boolean): string {
    this.setStyles({ [property]: value }, priority);
    return (this.computed() as any)[property];
  }

  /** Sets several styles of the content without making the browser compute them, as the return value of `css` does. */
  setStyles(styles: Record<string, Value>, priority = false): void {
    const suffix = priority ? " !important" : "";
    this.styles.set(Object.fromEntries(Object.entries(styles).map(([name, value]) => [name, value ? value + suffix : ""])));
    this.restyled();
  }

  /** Reads the viewport of the document; with options, also writes it. */
  viewport(options?: ViewportSettings): Viewport {
    if (!options) return readViewport(this.document);
    const settings = writeViewport(this.document, options);
    this.window.scrollTo(0, 0);
    return settings;
  }

  /** Lays the content out in a single column that grows downwards (or sideways, for vertical text). */
  size(width?: number | null, height?: number | null): void {
    this.layoutStyle("scrolling");
    writeViewport(this.document, { ...PAGE_VIEWPORT, ...(width && { width }), ...(height && { height }) });
    this.styles.setLayout(scrolledStyles(width, height));
  }

  /** Lays the content out in columns as high as the page. */
  columns(width: number, height: number, columnWidth: number, gap: number, dir?: string): void {
    const isVertical = this.writingMode().startsWith("vertical");
    this.layoutStyle("paginated");
    if (dir === "rtl" && !isVertical) this.direction(dir);
    writeViewport(this.document, { ...PAGE_VIEWPORT, width, height });
    this.styles.setLayout(columnStyles({ width, height, columnWidth, gap }, isVertical));
  }

  /** Scales the content from its top left corner. The offsets are in the units of the content. */
  scaler(scale: number, offsetX = 0, offsetY = 0): void {
    this.setStyles({ "transform-origin": "top left", transform: `scale(${scale}) translate(${offsetX}px, ${offsetY}px)` });
  }

  /**
   * Scales a fixed layout page to fit into a width and height, in the middle of the room left. Without `centered` it stays
   * next to the other page of the spread.
   */
  fit(width: number, height: number, section?: { properties: string[] }, centered = false): void {
    const page = fixedPageSize(this.content, { width, height });
    const scale = Math.min(width / page.width, height / page.height);
    const left = width - page.width * scale;
    const top = height - page.height * scale;
    const isLeftPage = !centered && section?.properties.includes("page-spread-left");

    this.layoutStyle("paginated");
    this.overflow("hidden");
    this.styles.setLayout({ ...fixedStyles(page, scale), ...(isLeftPage && { "margin-left": `${left}px` }) });
    this.scaler(scale, centered ? left / 2 / scale : 0, top / 2 / scale);
  }

  layoutStyle(style?: string): string {
    if (style) this.system.layoutStyle = style;
    return this.system.layoutStyle;
  }

  epubReadingSystem(name: string, version: string): ReadingSystem {
    this.system = readingSystem(name, version, this.system?.layoutStyle ?? "paginated");
    publish(this.system, this.window);
    return this.system;
  }

  /** Adds a stylesheet by its url. With a key it takes the place of the one added with the same key. */
  async addStylesheet(src: string, key?: string): Promise<boolean> {
    const loaded = await addLink(this.document, src, key && `${INSERTED}link-${key}`);
    this.restyled();
    return loaded;
  }

  /** Adds a <style>. With a key it takes the place of the one added with the same key. */
  addStylesheetCss(css: string, key = ""): boolean {
    if (!css) return false;
    const style = this.insertedStyle(key);
    if (style.textContent !== css) {
      style.textContent = css;
      this.restyled();
    }
    return true;
  }

  /** Same as `addStylesheetCss`, from an object or a list of rules. Without a key the rules are added to the previous ones. */
  addStylesheetRules(rules: StyleRules, key?: string): boolean {
    const css = rules && toCss(rules);
    if (key || !css) return this.addStylesheetCss(css, key);
    this.insertedStyle("").append(css + "\n");
    this.restyled();
    return true;
  }

  private insertedStyle(key: string): HTMLElement {
    return styleElement(this.document, `${INSERTED}css-${key}`);
  }

  /** Removes what was added with a key. */
  removeStylesheet(key: string): void {
    for (const kind of ["css", "link"]) removeInserted(this.document.getElementById(`${INSERTED}${kind}-${key}`));
    this.restyled();
  }

  /**
   * Writes the styles every book needs to fit its pages: `defaults` goes before the styles of the book, so anything there
   * wins over it, and `required` after them. What does not fit in `room` in spite of them is made smaller.
   */
  setBaseStyles(defaults: string, required = "", room?: Size): void {
    const first = styleElement(this.document, "epubjs-defaults", "prepend");
    const last = styleElement(this.document, "epubjs-required");
    if (first.textContent !== defaults) first.textContent = defaults;
    if (last.textContent !== required) last.textContent = required;
    this.fitter.setRoom(room);
  }

  addScript(src: string): Promise<boolean> {
    const script = this.document.createElement("script");
    script.async = true;
    script.src = src;
    return loadInHead(script);
  }

  addClass(className: string): void {
    this.content.classList.add(className);
    this.restyled();
  }

  removeClass(className: string): void {
    this.content.classList.remove(className);
    this.restyled();
  }

  root(): HTMLElement {
    return this.documentElement;
  }

  /** Position of a CFI or of an "#id". */
  locationOf(target: string | EpubCFI, ignoreClass?: string): { left: number; top: number } {
    const isCfi = typeof target !== "string" || this.epubcfi.isCfiString(target);
    const range = isCfi ? this.range(target, ignoreClass) : rangeOfHash(this.document, target);
    const box = range && boxAt(range, this.content);
    return { left: box?.left ?? 0, top: box?.top ?? 0 };
  }

  range(cfi: string | EpubCFI, ignoreClass?: string): Range {
    return new EpubCFI(cfi).toRange(this.document, ignoreClass);
  }

  cfiFromRange(range: Range, ignoreClass?: string): string {
    return new EpubCFI(range, this.cfiBase, ignoreClass).toString();
  }

  cfiFromNode(node: Node, ignoreClass?: string): string {
    return new EpubCFI(node, this.cfiBase, ignoreClass).toString();
  }

  /** CFIs of the start and end of every page. */
  map(layout: MappingLayout): CfiPair[] {
    return this.mapping(layout).section({ contents: this, section: { cfiBase: this.cfiBase } });
  }

  mapPage(cfiBase: string, layout: MappingLayout, start: number, end: number, dev?: boolean): CfiPair | undefined {
    return this.mapping(layout, dev).page(this, cfiBase, start, end);
  }

  private mapping(layout: MappingLayout, dev?: boolean): Mapping {
    const isScrolled = (layout.props ?? layout).flow === "scrolled";
    const isVertical = this.writingMode().startsWith("vertical");
    return new Mapping(layout, this.computed().direction, isVertical === isScrolled ? "horizontal" : "vertical", dev);
  }

  private listen(): void {
    const { signal } = this.listening;
    const forward = (event: Event) => this.emit(event.type, event);
    for (const type of DOM_EVENTS) this.document.addEventListener(type, forward, { passive: true, signal });
    onLink(this.content, (href) => this.emit(EVENTS.CONTENTS.LINK_CLICKED, href), signal);
    onSelected(this.document, (range) => this.onSelected(range), signal);
    onLoaded(this.document, (element) => this.onLoaded(element), signal);
    onResized(this.content, () => this.changed(), signal);
  }

  private onSelected(range: Range): void {
    this.emit(EVENTS.CONTENTS.SELECTED, this.cfiFromRange(range));
    this.emit(EVENTS.CONTENTS.SELECTED_RANGE, range);
  }

  private onLoaded(element?: Element): void {
    this.hasLoaded = true;
    if (!element?.matches(MEDIA)) return this.restyled();
    forgetFit(element);
    this.changed();
  }

  /** Whatever had been made to fit may have another size now. */
  private restyled(): void {
    this.fitter.reset();
    this.changed();
  }

  /** Something may have moved: tells it once, in the next frame. */
  private changed(): void {
    this.fitter.invalidate();
    if (this.active) this.frame ||= requestAnimationFrame(this.resizeCheck);
  }

  private resizeCheck = (): void => {
    const { hasLoaded, _size } = this;
    const size = { width: this.textWidth(), height: this.textHeight() };
    this.frame = 0;
    this.hasLoaded = false;
    if (size.width !== _size.width || size.height !== _size.height) {
      this._size = size;
      this.emit(EVENTS.CONTENTS.RESIZE, size);
    } else if (hasLoaded) {
      this.expand();
    }
  };

  expand(): void {
    this.emit(EVENTS.CONTENTS.EXPAND);
  }

  destroy(): void {
    this.active = false;
    this.listening.abort();
    cancelAnimationFrame(this.frame);
  }
}

export default Contents;
