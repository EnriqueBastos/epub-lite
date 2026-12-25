import Annotations from "./annotations";
import type Book from "./book";
import type Contents from "./contents";
import EpubCFI from "./epubcfi";
import { applyBaseStyles } from "./layout";
import { DefaultViewManager, type ManagerOptions, type ViewLocation } from "./managers/default";
import { loadContinuousManager } from "./managers/load-continuous";
import type { Length } from "./managers/helpers/stage";
import { AdjustableRendition } from "./rendition/adjustable";
import { addToHead } from "./rendition/head";
import { toLocation } from "./rendition/location";
import { LocationReporter } from "./rendition/reporter";
import type { Location, RenditionOptions } from "./rendition/types";
import type Section from "./section";
import Themes from "./themes";
import { DOM_EVENTS, EVENTS } from "./utils/constants";
import { defer, isFloat, type Deferred } from "./utils/core";
import { Hook } from "./utils/hook";
import { Queue } from "./utils/queue";
import { IframeView } from "./views/iframe";

export type { DisplayedLocation, Location, RenditionOptions } from "./rendition/types";

const { RENDITION, MANAGERS, VIEWS, CONTENTS } = EVENTS;
const HOOKS = ["display", "serialize", "content", "unloaded", "layout", "render", "show"] as const;

const ignoreErrors = () => {};

/** Shows a book in an element. */
export class Rendition extends AdjustableRendition {
  hooks: Record<(typeof HOOKS)[number], Hook>;
  themes: Themes;
  annotations: Annotations;
  epubcfi = new EpubCFI();
  q: Queue = new Queue(this);
  started: Promise<void>;
  ViewManager?: any;
  View?: any;

  private starting = defer();
  private startError?: unknown;
  private displaying?: Deferred<undefined>;
  private lastRequest = 0;
  private displayAnnounced: Promise<void> = Promise.resolve();
  private renderAnnounced: Promise<unknown> = Promise.resolve();
  private stylingFrame = 0;
  private hooked = new WeakSet<object>();
  private injections: ((doc: Document) => void)[];
  private reporter = new LocationReporter(this);

  constructor(book: Book, options: RenditionOptions = {}) {
    super(book, options);
    if (this.settings.manager && typeof this.settings.manager === "object") this.manager = this.settings.manager;

    this.hooks = Object.fromEntries(HOOKS.map((name) => [name, new Hook(this)])) as Rendition["hooks"];
    this.hooks.content.register(this.handleLinks.bind(this), this.passEvents.bind(this));
    this.injections = this.createInjections();
    book.spine.hooks.content.register(...this.injections);
    this.themes = new Themes(this);
    this.annotations = new Annotations(this);

    this.started = this.starting.promise;
    this.started.catch(ignoreErrors);
    this.startWhenOpened();
  }

  private createInjections(): ((doc: Document) => void)[] {
    const { stylesheet, script } = this.settings;
    const injections = [this.injectIdentifier, stylesheet && this.injectStylesheet, script && this.injectScript];
    return injections.flatMap((inject) => (inject ? inject.bind(this) : []));
  }

  /** Changes the styles of every chapter that is loaded. The reader stays at the same text. */
  restyle(change: (contents: Contents) => void): void {
    cancelAnimationFrame(this.stylingFrame);
    this.stylingFrame = requestAnimationFrame(() => this.manager?.reflow?.());
    if (this.manager?.restyle) this.manager.restyle(change);
    else this.getContents().forEach(change);
  }

  private startWhenOpened(): void {
    this.q
      .enqueue(() => Promise.race([this.book.opened, this.started]))
      .then(() => this.book && this.start())
      .catch((error) => {
        this.startError = error;
        this.starting.reject(error);
      });
    this.q.enqueue(() => this.started).catch(ignoreErrors);
  }

  /** Sets the manager to use, before the rendition starts. */
  setManager(manager: any): void {
    this.manager = manager;
  }

  /** Gives a promise for the one that is not always in the bundle. */
  requireManager(manager: string | Function | object): any {
    if (manager === "default") return DefaultViewManager;
    return manager === "continuous" ? loadContinuousManager() : manager;
  }

  requireView(view: string | Function | object): any {
    return view === "iframe" ? IframeView : view;
  }

  /** Called when the book is open. */
  async start(): Promise<void> {
    if (!this.manager) this.ViewManager = await this.requireManager(this.settings.manager!);
    // It may have been destroyed meanwhile
    if (!this.book) return;
    this.readBookSettings();
    this.manager ??= this.createManager();
    this.applyBookLayout();
    this.listenToManager();
    this.emit(RENDITION.STARTED);
    this.starting.resolve();
  }

  private createManager(): any {
    const { book, settings } = this;
    this.View = this.requireView(settings.view!);
    const options: ManagerOptions = {
      settings,
      view: this.View,
      queue: this.q,
      request: book.load.bind(book),
      onContents: (contents) => this.runContentHooks(contents),
      onUnload: (section) => this.unloadSection(section),
    };
    return new this.ViewManager(options);
  }

  private unloadSection(section: Section): void {
    this.book?.resources?.release(section.url);
    section.unload();
  }

  private listenToManager(): void {
    const { manager } = this;
    manager.on(MANAGERS.ADDED, (view: IframeView) => this.afterDisplayed(view));
    manager.on(MANAGERS.REMOVED, (view: IframeView) => this.afterRemoved(view));
    manager.on(MANAGERS.RESIZED, (size: object, epubcfi?: string) => this.onResized(size, epubcfi));
    manager.on(MANAGERS.RESIZE, () => this.reporter.queueReflowReport());
    manager.on(MANAGERS.ORIENTATION_CHANGE, (orientation: unknown) => this.onOrientationChange(orientation));
    manager.on(MANAGERS.SCROLLED, () => void this.q.enqueue(() => this.reporter.reportIfChanged()).catch(ignoreErrors));
    manager.on(VIEWS.LOAD_ERROR, (error: unknown) => this.emit(RENDITION.DISPLAY_ERROR, error));
  }

  /** Puts the book in an element, given itself or by its id. */
  attachTo(element: Element | string): Promise<void> {
    const attached = this.q.enqueue(() => this.attach(element));
    // `display` tells about it
    attached.catch(ignoreErrors);
    return attached;
  }

  private attach(element: Element | string): void {
    if (!this.manager) return;
    const { width, height } = this.settings;
    try {
      this.manager.render(typeof element === "string" ? document.getElementById(element) : element, { width, height });
    } catch (error) {
      this.startError = error;
      throw error;
    }
    this.emit(RENDITION.ATTACHED);
  }

  /**
   * Shows a point of the book: a CFI, the href of a chapter with or without a fragment, its index, or a percentage (0.5)
   * once there are locations. Rejects if there is no such place or it cannot be loaded; resolves without a value if
   * another call comes before it is shown.
   */
  display(target?: string | number): Promise<any> {
    const request = ++this.lastRequest;
    this.displaying?.resolve(undefined);
    return this.q.enqueue(() => (request === this.lastRequest && this.book ? this._display(target) : undefined));
  }

  private async _display(target?: string | number): Promise<Section | undefined> {
    const announced = defer();
    this.displayAnnounced = announced.promise;
    try {
      const section = await this.showUnlessSuperseded(target);
      if (!section || !this.book) return;
      // It goes before `rendered`, as in epub.js
      this.emit(RENDITION.DISPLAYED, section);
      announced.resolve();
      await this.renderedOrLate();
      await this.reporter.report();
      return section;
    } catch (error) {
      this.emit(RENDITION.DISPLAY_ERROR, error);
      throw error;
    } finally {
      announced.resolve();
    }
  }

  private async showUnlessSuperseded(target?: string | number): Promise<Section | undefined> {
    const displaying = (this.displaying = defer<undefined>());
    try {
      return await Promise.race([displaying.promise, this.show(target)]);
    } finally {
      if (this.displaying === displaying) this.displaying = undefined;
    }
  }

  private async show(target?: string | number): Promise<Section> {
    if (this.startError) throw this.startError;
    const place = this.resolvePercentage(target);
    const section = this.book.spine.get(place);
    if (!section) throw new Error("No Section Found");
    await this.manager.display(section, place);
    return section;
  }

  private resolvePercentage(target?: string | number): string | number | undefined {
    const { locations } = this.book;
    return isFloat(target) && locations.length() ? locations.cfiFromPercentage(parseFloat(String(target))) : target;
  }

  /** `relocated` comes after `rendered`, unless a hook takes its time. */
  private renderedOrLate(): Promise<unknown> {
    return Promise.race([this.renderAnnounced, new Promise((resolve) => setTimeout(resolve))]);
  }

  /** Once per document, whichever manager or view shows it. */
  private runContentHooks(contents?: Contents): Promise<void> | undefined {
    if (!contents || this.hooked.has(contents) || !this.book) return;
    this.hooked.add(contents);
    return this.hooks.content.trigger(contents, this);
  }

  private afterDisplayed(view: IframeView): void {
    this.forwardMarkClicks(view);
    const hooks = [this.runContentHooks(view.contents), this.hooks.render.trigger(view, this)];
    this.renderAnnounced = Promise.all([...hooks, this.displayAnnounced]).then(() => {
      if (this.book) this.emit(RENDITION.RENDERED, view.section, view);
    });
  }

  private forwardMarkClicks(view: IframeView): void {
    if (this.hooked.has(view)) return;
    this.hooked.add(view);
    view.on(VIEWS.MARK_CLICKED, (cfiRange: string, data: object) => this.emit(RENDITION.MARK_CLICKED, cfiRange, data, view.contents));
  }

  private afterRemoved(view: IframeView): void {
    this.hooks.unloaded.trigger(view, this);
    this.emit(RENDITION.REMOVED, view.section, view);
  }

  private onResized(size: object, epubcfi?: string): void {
    this.emit(RENDITION.RESIZED, size, epubcfi);
    const hasKeptViews = !this.manager.outdated && this.manager.views?.length;
    if (hasKeptViews) this.reporter.queueReflowReport();
    else this.redisplay(epubcfi);
  }

  onOrientationChange(orientation: unknown): void {
    this.emit(RENDITION.ORIENTATION_CHANGE, orientation);
  }

  protected redisplay(target: string | undefined = this.manager?.target ?? this.location?.start.cfi): void {
    if (this.location && this.book) this.display(target).catch(ignoreErrors);
  }

  /** Moves to an offset within the chapter. `display` is what you want most of the time. */
  moveTo(offset: { left: number; top: number }): void {
    this.manager?.moveTo(offset);
  }

  /** Sets the size, or measures the container again if none is given. */
  resize(width?: Length, height?: Length, epubcfi?: string): void {
    if (width) this.settings.width = width;
    if (height) this.settings.height = height;
    this.manager?.resize(width, height, epubcfi);
  }

  clear(): void {
    this.manager?.clear();
  }

  /** Next page. Resolves when it is on screen and `relocated` has been emitted. */
  next(): Promise<void> {
    return this.q.enqueue(() => this.move("next"));
  }

  /** Previous page. */
  prev(): Promise<void> {
    return this.q.enqueue(() => this.move("prev"));
  }

  private async move(way: "next" | "prev"): Promise<void> {
    if (!this.manager) return;
    const { renderAnnounced } = this;
    await this.manager[way]();
    if (renderAnnounced !== this.renderAnnounced) await this.renderedOrLate();
    await this.reporter.report();
  }

  /** Works out where the reader is and emits `relocated`. */
  reportLocation(): Promise<void> {
    return this.q.enqueue(() => this.reporter.report());
  }

  currentLocation(): any {
    const views = this.manager?.currentLocation();
    if (views instanceof Promise) return views.then((resolved) => this.located(resolved));
    return views && this.located(views);
  }

  located(views: ViewLocation[]): Location {
    return toLocation(this.book, views);
  }

  /** Can be called at any time; whatever is pending resolves without a value. */
  destroy(): void {
    if (!this.book) return;
    this.lastRequest++;
    cancelAnimationFrame(this.stylingFrame);
    this.injections.forEach((inject) => this.book.spine.hooks?.content.deregister(inject));
    this.q.clear();
    this.manager?.destroy();
    this.displaying?.resolve(undefined);
    this.starting.resolve();
    this.book = undefined as any;
    this.manager = undefined;
  }

  /** Forwards the events of a chapter. */
  passEvents(contents: Contents): void {
    DOM_EVENTS.forEach((type) => contents.on(type, (event: Event) => this.emit(event.type, event, contents)));
    contents.on(CONTENTS.SELECTED, (cfiRange: string) => this.emit(RENDITION.SELECTED, cfiRange, contents));
  }

  /** Links to other places of the book. If one fails, `displayerror` says so. */
  handleLinks(contents: Contents): void {
    contents?.on(CONTENTS.LINK_CLICKED, (href: string) => void this.display(this.book.path!.relative(href)).catch(ignoreErrors));
  }

  /** Range of a CFI, if its chapter is on screen. */
  getRange(cfi: string, ignoreClass?: string): Range {
    const { spinePos } = new EpubCFI(cfi);
    const view = this.manager?.visible().find((item: IframeView) => item.index === spinePos);
    return view?.contents?.range(cfi, ignoreClass) ?? undefined;
  }

  /** Keeps images within a page. The layout already does it for every chapter. */
  async adjustImages(contents: Contents): Promise<void> {
    if (this._layout && this._layout.name !== "pre-paginated") applyBaseStyles(contents, this._layout);
  }

  /** Contents of the chapters on screen. */
  getContents(): Contents[] {
    return this.manager?.getContents() ?? [];
  }

  /** Views on screen. */
  views(): any {
    return this.manager?.views ?? [];
  }

  injectStylesheet(doc: Document): void {
    addToHead(doc, "link", { type: "text/css", rel: "stylesheet", href: this.settings.stylesheet! });
  }

  injectScript(doc: Document): void {
    // The text prevents a self closing tag, which is not one in HTML
    addToHead(doc, "script", { type: "text/javascript", src: this.settings.script! }).textContent = " ";
  }

  injectIdentifier(doc: Document): void {
    const { identifier } = this.book.packaging!.metadata;
    addToHead(doc, "meta", { name: "dc.relation.ispartof", ...(identifier && { content: identifier }) });
  }
}

export default Rendition;
