import { CHANGES } from "./element/changes";
import type { EpubViewerEventDetails, EpubViewerEventMap, EpubViewerProperties } from "./element/types";
import { Book, type Rendition } from "./index";
import type { Location } from "./rendition";
import { isFloat } from "./utils/core";

export type { EpubViewerEventDetails, EpubViewerEventMap, EpubViewerJSX, EpubViewerProperties } from "./element/types";

type Name = keyof EpubViewerProperties;

const TAG_NAME = "epub-viewer";
const PROPERTIES: Name[] = ["src", "location", "flow", "spread", "manager", "fontSize", "theme", "options"];
const ATTRIBUTES = ["src", "location", "flow", "spread", "manager", "font-size"];

// In a shadow root, neither the styles of the page nor a framework that renders again can touch the book
const TEMPLATE = "<style>:host{display:block}:host([hidden]){display:none}div{height:100%}</style><div></div>";

// Servers have no elements
const BaseElement = globalThis.HTMLElement ?? (class {} as typeof HTMLElement);

const ignoreErrors = () => {};

/** An attribute that is not there is null, a property that has not been set is undefined. */
const isSame = (a: unknown, b: unknown): boolean => (a ?? null) === (b ?? null);

const withoutEmpty = (options: object): object => Object.fromEntries(Object.entries(options).filter(([, value]) => value != null));

/** `<epub-viewer src="/book.epub">`: a book in the room that the element has. */
export class EpubViewerElement extends BaseElement {
  static observedAttributes = ATTRIBUTES;

  private values: EpubViewerProperties = {};
  private changed = new Set<Name>();
  private reading?: { book: Book; rendition: Rendition };
  private lastRequest = 0;

  constructor() {
    super();
    this.attachShadow({ mode: "open" }).innerHTML = TEMPLATE;
    this.adoptEarlyProperties();
  }

  /** The ones set before the element was defined hide the accessors of the class. */
  private adoptEarlyProperties(): void {
    for (const name of PROPERTIES.filter((name) => Object.prototype.hasOwnProperty.call(this, name))) {
      const value = this[name];
      delete this[name];
      Object.assign(this, { [name]: value });
    }
  }

  /** There is one once the element is in the page and has a `src`. */
  get book(): Book | undefined {
    return this.reading?.book;
  }

  get rendition(): Rendition | undefined {
    return this.reading?.rendition;
  }

  get src(): EpubViewerProperties["src"] {
    return this.values.src;
  }
  set src(src) {
    this.change("src", src);
  }

  get location(): EpubViewerProperties["location"] {
    return this.values.location;
  }
  set location(location) {
    this.change("location", location);
  }

  get flow(): EpubViewerProperties["flow"] {
    return this.values.flow;
  }
  set flow(flow) {
    this.change("flow", flow);
  }

  get spread(): EpubViewerProperties["spread"] {
    return this.values.spread;
  }
  set spread(spread) {
    this.change("spread", spread);
  }

  get manager(): EpubViewerProperties["manager"] {
    return this.values.manager;
  }
  set manager(manager) {
    this.change("manager", manager);
  }

  get fontSize(): EpubViewerProperties["fontSize"] {
    return this.values.fontSize;
  }
  set fontSize(size) {
    this.change("fontSize", size);
  }

  get theme(): EpubViewerProperties["theme"] {
    return this.values.theme;
  }
  set theme(theme) {
    // Rules written in a template are a new object each time it is rendered
    if (JSON.stringify(theme) !== JSON.stringify(this.values.theme)) this.change("theme", theme);
  }

  get options(): EpubViewerProperties["options"] {
    return this.values.options;
  }
  set options(options) {
    this.values.options = options;
  }

  next(): Promise<void> {
    this.update();
    return this.rendition?.next() ?? Promise.resolve();
  }

  prev(): Promise<void> {
    this.update();
    return this.rendition?.prev() ?? Promise.resolve();
  }

  /** Same as setting `location`, for who needs to know when it is on screen. Rejects if there is no such place. */
  async display(target?: string | number): Promise<void> {
    this.update();
    await this.show(target);
  }

  connectedCallback(): void {
    this.updateSoon();
  }

  disconnectedCallback(): void {
    this.close();
  }

  /** `moveBefore` keeps the book open if this method exists. */
  connectedMoveCallback(): void {}

  attributeChangedCallback(attribute: string, _: string | null, value: string | null): void {
    Object.assign(this, { [attribute === "font-size" ? "fontSize" : attribute]: value });
  }

  private change<N extends Name>(name: N, value: EpubViewerProperties[N]): void {
    if (isSame(value, this.values[name])) return;
    this.values[name] = value;
    this.changed.add(name);
    this.updateSoon();
  }

  /** Frameworks set the properties one by one, and before or after putting the element in the page. */
  private updateSoon(): void {
    queueMicrotask(() => this.update());
  }

  private update(): void {
    if (!this.isConnected) return;
    const { changed } = this;
    this.changed = new Set();
    if (changed.has("src") && !changed.has("location")) this.values.location = undefined;

    if (changed.has("src") || !this.reading) this.open();
    else if (changed.has("manager")) this.render(this.reading.book);
    else this.adapt(this.reading.rendition, changed);
  }

  private open(): void {
    this.close();
    const { src, options } = this.values;
    if (!src) return;
    const book = new Book(src, options);
    this.render(book);
    book.ready.then(() => {
      if (book === this.book) this.tell("ready", this.reading!);
    }, ignoreErrors);
  }

  private close(): void {
    this.reading?.book.destroy();
    this.reading = undefined;
  }

  private render(book: Book): void {
    const { options, flow, spread, manager, theme, fontSize } = this.values;
    this.rendition?.destroy();
    const rendition = book.renderTo(this.shadowRoot!.lastElementChild!, { ...options, ...withoutEmpty({ flow, spread, manager }) });
    this.reading = { book, rendition };
    this.forwardEvents(rendition);
    if (theme) CHANGES.theme!(rendition, theme);
    if (fontSize) CHANGES.fontSize!(rendition, fontSize);
    this.show(this.values.location).catch(ignoreErrors);
  }

  private adapt(rendition: Rendition, changed: Set<Name>): void {
    changed.forEach((name) => CHANGES[name]?.(rendition, this.values[name]));
    if (changed.has("location")) this.show(this.values.location).catch(ignoreErrors);
  }

  private async show(target: EpubViewerProperties["location"]): Promise<void> {
    const { rendition } = this;
    const request = ++this.lastRequest;
    if (isFloat(target)) await this.locate();
    if (request === this.lastRequest) await rendition?.display(target ?? undefined);
  }

  /** A percentage has no meaning until the length of the book is known. */
  private async locate(): Promise<void> {
    const { book } = this;
    if (book?.locations.length()) return;
    await book?.ready;
    await book?.locations.generate();
  }

  private forwardEvents(rendition: Rendition): void {
    rendition.on("relocated", (location: Location) => {
      this.remember(location);
      this.tell("relocated", location);
    });
    rendition.on("rendered", (section, view) => this.tell("rendered", { section, view }));
    rendition.on("selected", (cfiRange, contents) => this.tell("selected", { cfiRange, contents }));
    rendition.on("displayerror", (error) => {
      this.remember(rendition.location);
      this.tell("bookerror", error);
    });
  }

  private remember(location?: Location): void {
    const isLeaving = this.changed.has("location");
    if (location && !isLeaving) this.values.location = location.start.cfi;
  }

  private tell<Type extends keyof EpubViewerEventDetails>(type: Type, detail: EpubViewerEventDetails[Type]): void {
    this.dispatchEvent(new CustomEvent(type, { detail, bubbles: true }));
  }
}

type Listener<Type extends keyof EpubViewerEventMap> = (this: EpubViewerElement, event: EpubViewerEventMap[Type]) => unknown;

export interface EpubViewerElement {
  addEventListener<Type extends keyof EpubViewerEventMap>(type: Type, listener: Listener<Type>, options?: boolean | AddEventListenerOptions): void;
  addEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions): void;
  removeEventListener<Type extends keyof EpubViewerEventMap>(type: Type, listener: Listener<Type>, options?: boolean | EventListenerOptions): void;
  removeEventListener(type: string, listener: EventListenerOrEventListenerObject, options?: boolean | EventListenerOptions): void;
}

declare global {
  interface HTMLElementTagNameMap {
    "epub-viewer": EpubViewerElement;
  }
}

if (globalThis.customElements && !customElements.get(TAG_NAME)) customElements.define(TAG_NAME, EpubViewerElement);
