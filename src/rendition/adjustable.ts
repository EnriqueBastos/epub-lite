import type Book from "../book";
import { Layout } from "../layout";
import { EVENTS } from "../utils/constants";
import { Emitter } from "../utils/emitter";
import { DEFAULT_OPTIONS, type Location, type RenditionOptions } from "./types";

/** How the pages are laid out, and what can be changed of it while the book is on screen. */
export abstract class AdjustableRendition extends Emitter {
  settings: RenditionOptions;
  /** Last location reported. */
  location!: Location;
  // Any class with the interface of DefaultViewManager
  manager?: any;

  protected _layout?: Layout;

  constructor(public book: Book, options: RenditionOptions) {
    super();
    this.settings = { ...DEFAULT_OPTIONS, ...options };
  }

  protected abstract redisplay(): void;

  protected applyBookLayout(): void {
    const { settings } = this;
    const { metadata } = this.book.packaging!;
    this.direction(metadata.direction || settings.defaultDirection);
    settings.globalLayoutProperties = this.determineLayoutProperties(metadata);
    this.flow(settings.globalLayoutProperties.flow);
    this.layout(settings.globalLayoutProperties);
  }

  protected readBookSettings(): void {
    const { book, settings } = this;
    const { layout, spread } = book.packaging!.metadata;
    const isFixed = layout === "pre-paginated" || book.displayOptions?.fixedLayout === "true";
    if (!settings.layout && isFixed) settings.layout = "pre-paginated";
    if (spread === "none") settings.spread = "none";
    if (spread === "both") settings.spread = "always";
  }

  determineLayoutProperties(metadata: Record<string, any>): Record<string, any> {
    const choose = (name: string, fallback: unknown) => this.settings[name] || metadata[name] || fallback;
    return {
      layout: choose("layout", "reflowable"),
      spread: choose("spread", "auto"),
      orientation: choose("orientation", "auto"),
      flow: choose("flow", "auto"),
      viewport: metadata.viewport || "",
      minSpreadWidth: choose("minSpreadWidth", DEFAULT_OPTIONS.minSpreadWidth),
      direction: choose("direction", "ltr"),
    };
  }

  /** "paginated", "scrolled", "scrolled-doc" or "auto". */
  flow(flow: string): void {
    const type = flow.startsWith("scrolled") ? "scrolled" : "paginated";
    this.settings.flow = flow;
    this.rebuild(() => {
      this._layout?.flow(type);
      if (this._layout) this.manager?.applyLayout(this._layout);
      this.manager?.updateFlow(type);
    });
  }

  layout(settings?: Record<string, any>): Layout | undefined {
    if (settings) this.setLayout(new Layout(settings));
    return this._layout;
  }

  private setLayout(layout: Layout): void {
    this._layout = layout;
    layout.spread(layout.settings.spread, this.settings.minSpreadWidth);
    layout.on(EVENTS.LAYOUT.UPDATED, (props: object, changed: object) => this.emit(EVENTS.RENDITION.LAYOUT, props, changed));
    this.rebuild(() => this.manager?.applyLayout(layout));
  }

  /** "none", "always" or "auto": two pages from `min` pixels up. */
  spread(spread: string, min?: number): void {
    this.settings.spread = spread;
    if (min) this.settings.minSpreadWidth = min;
    const change = () => {
      this._layout?.spread(spread, min);
      if (this.manager?.isRendered()) this.manager.updateLayout();
    };
    // Other pages go together in a fixed layout; text only needs other columns
    if (this._layout?.name === "pre-paginated") this.rebuild(change);
    else change();
  }

  direction(dir = "ltr"): void {
    this.settings.direction = dir;
    this.rebuild(() => this.manager?.direction(dir));
  }

  /** Makes the change with the current page still on screen; the new one takes its place when it is ready. */
  private rebuild(change: () => void): void {
    const { manager } = this;
    const isShown = manager?.isRendered() && this.location;
    if (isShown) manager.invalidate ? manager.invalidate() : manager.clear();
    change();
    if (isShown) this.redisplay();
  }
}
