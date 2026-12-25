import type Contents from "../contents";
import type Layout from "../layout";
import type Section from "../section";
import { EVENTS } from "../utils/constants";
import { isNumber } from "../utils/core";
import { Queue } from "../utils/queue";
import type { IframeView, ViewSize } from "../views/iframe";
import { createAnchor, lengthAt, scrollWithin, showAnchor, type Anchor } from "./helpers/anchor";
import { locateView, type ViewLocation } from "./helpers/location";
import type { Offset } from "./helpers/pager";
import { contentsOf, Preloader, type PreparedSpread } from "./helpers/preloader";
import { adjacent, type Way } from "./helpers/spreads";
import { StagedManager, type ManagerOptions } from "./staged";

export type { ManagerOptions } from "./staged";
export type { ViewLocation } from "./helpers/location";

const SCROLL_END_DELAY = 20;

/** Shows one section at a time, in pages or scrolled. */
export class DefaultViewManager extends StagedManager {
  View: ManagerOptions["view"];
  request: ManagerOptions["request"];
  q = new Queue(this);
  location: ViewLocation[] = [];

  protected afterScrolled?: ReturnType<typeof setTimeout>;
  protected anchor?: Anchor;
  /** The reader has moved since the anchor was set. */
  protected moved = false;
  /** Grows with each move, for the ones still loading to know that they are late. */
  protected turn = 0;
  private preloader = new Preloader(this);
  private onUnload: ManagerOptions["onUnload"];

  constructor(options: ManagerOptions) {
    super(options);
    this.View = options.view;
    this.request = options.request;
    this.onUnload = options.onUnload;
  }

  override destroy(): void {
    clearTimeout(this.afterScrolled);
    this.clear();
    this.preloader.clear();
    super.destroy();
  }

  createView(section: Section, forceRight?: boolean | number, side?: "left" | "right"): IframeView {
    const view = new this.View(section, { ...this.viewSettings, layout: this.layout, axis: this.settings.axis, forceRight, side });
    // A chapter that waits must not change how the current one is shown
    const whenShown = <T extends unknown[]>(action: (...args: T) => void) => (...args: T) => {
      if (this.views.indexOf(view) > -1) action(...args);
    };
    view.onResize = whenShown((resized, size) => this.afterResized(resized, size));
    view.on(EVENTS.VIEWS.AXIS, whenShown((axis: string) => this.updateAxis(axis)));
    view.on(EVENTS.VIEWS.WRITING_MODE, whenShown((mode: string) => this.updateWritingMode(mode)));
    return view;
  }

  /** Frees what the views had loaded, unless another one shows the same section. */
  unload(views: IframeView[]): void {
    const used = new Set([...this.views.all(), ...this.preloader.views].map((view) => view.index));
    views.filter((view) => !used.has(view.index)).forEach((view) => this.onUnload?.(view.section));
  }

  protected preload(): void {
    const neighbours = this.neighbours();
    if (this.canPreload) this.preloader.preload(neighbours);
    else this.preloader.keepOnly(neighbours);
  }

  private get canPreload(): boolean {
    return this.settings.preload !== false && this.name === "default" && !this.stage.hidden;
  }

  private neighbours(): Section[] {
    if (!this.views.length) return [];
    return [this.views.last().section.next(), this.views.first().section.prev()].filter((section) => !!section) as Section[];
  }

  async display(section: Section, target?: string | number): Promise<void> {
    const turn = ++this.turn;
    this.anchor = { index: section.index, target: pointIn(section, target) };
    this.moved = false;
    if (!this.outdated && this.views.find(section)) return this.restore();

    this.preloader.keepOnly([section, ...this.neighbours()]);
    const spread = this.preloader.prepare(section);
    await spread.ready;
    if (turn === this.turn) this.swap(spread, () => this.restore());
  }

  next(): Promise<void> {
    return this.go(1);
  }

  prev(): Promise<void> {
    return this.go(-1);
  }

  private async go(way: Way): Promise<void> {
    if (!this.views.length) return;
    const turn = ++this.turn;
    const page = this.pager.current + way;
    if (!this.isPaginated || !this.pager.has(page)) return this.openNeighbour(way, turn);
    this.moved = true;
    this.pager.show(page);
  }

  /** A broken chapter must not stop the reader from getting to the rest. */
  private async openNeighbour(way: Way, turn: number): Promise<void> {
    const { section: current } = way > 0 ? this.views.last() : this.views.first();
    for (let section = adjacent(current, way); section; section = adjacent(section, way)) {
      const spread = await this.loadOrReport(section);
      if (turn !== this.turn) return;
      if (!spread) continue;
      this.moved = true;
      return this.swap(spread, () => this.showEdge(way));
    }
  }

  private async loadOrReport(section: Section): Promise<PreparedSpread | undefined> {
    const spread = this.preloader.prepare(section);
    try {
      await spread.ready;
      return spread;
    } catch (error) {
      this.emit(EVENTS.VIEWS.LOAD_ERROR, error, section);
    }
  }

  private showEdge(way: Way): void {
    if (this.isPaginated) this.pager.show(way > 0 ? 0 : this.pager.count - 1);
    else this.scrollToStart();
  }

  /** All within one task, for the old page to be on screen until the new one is. */
  private swap(spread: PreparedSpread, showPlace: () => void): void {
    this.preloader.release(spread);
    this.replaceViews(spread.views);
    this.adaptTo(spread);
    showPlace();
    this.views.show();
    spread.views.forEach((view) => this.afterDisplayed(view));
    this.preload();
  }

  private replaceViews(views: IframeView[]): void {
    const replaced = this.clearViews();
    this.outdated = false;
    this.applyStage();
    this.views.adopt(...views);
    this.unload(replaced);
    views.forEach((view) => view.park?.(false));
  }

  private adaptTo(spread: PreparedSpread): void {
    const [{ settings, writingMode }] = spread.views;
    if (settings.axis && settings.axis !== this.settings.axis) {
      this.updateAxis(settings.axis);
      this.updateLayout();
    } else {
      this.preloader.refresh(spread);
    }
    this.updateWritingMode(writingMode);
  }

  private clearViews(): IframeView[] {
    const views = this.views.all().slice();
    views.filter((view) => view.displayed).forEach((view) => this.emit(EVENTS.MANAGERS.REMOVED, view));
    this.views.clear();
    return views;
  }

  clear(): void {
    this.turn++;
    this.unload(this.clearViews());
    if (this.container) this.scrollTo(0, 0, true);
  }

  moveTo(offset: Offset): void {
    const view = this.views.last();
    if (!view) return;
    if (this.isPaginated) this.pager.show(this.pager.pageAt(offset, view.width()));
    else scrollWithin(this, view, lengthAt(this, offset));
  }

  /** Goes back to the text the reader was at, wherever it is now. */
  protected restore(): void {
    const { anchor } = this;
    const view = anchor && this.viewAt(anchor.index);
    if (view?.displayed) this.showAnchor(view, anchor!);
  }

  protected showAnchor(view: IframeView, anchor: Anchor): void {
    showAnchor(this, view, anchor);
  }

  protected createAnchor(view: IframeView, target?: string): Anchor {
    return createAnchor(this, view, target);
  }

  private viewAt(index: number): IframeView | undefined {
    return this.views.all().find((view) => view.index === index);
  }

  afterDisplayed(view: IframeView): void {
    this.emit(EVENTS.MANAGERS.ADDED, view);
  }

  /** The text on screen has moved: a late font or image, a theme, a new size. */
  afterResized(view: IframeView, _size: ViewSize): void {
    const isPlaceKnown = !this.moved && !this.scroll.isEventPending;
    if (isPlaceKnown) this.restore();
    this.emit(EVENTS.MANAGERS.RESIZE, view.section);
  }

  protected override beforeResize(epubcfi?: string): void {
    if (epubcfi && this.views.length) this.anchor = { index: this.views.first().index, target: epubcfi };
  }

  override setLayout(layout: Layout): void {
    this.preloader.markStale();
    super.setLayout(layout);
  }

  /** The views have to be loaded again by the next `display`. */
  invalidate(): void {
    this.preloader.clear();
    this.outdated = this.views.length > 0;
  }

  /** CFI or `#id` that the reader is at. */
  get target(): string | undefined {
    return this.moved ? undefined : this.anchor?.target;
  }

  currentLocation(): ViewLocation[] {
    if (!this.stage || this.stage.hidden) return [];
    if (this.outdated) return this.location;
    this.scroll.acknowledge();
    this.location = this.visible().map((view) => this.locate(view));
    if (this.moved) this.updateAnchor();
    return this.location;
  }

  protected locate(view: IframeView): ViewLocation {
    return locateView(this, view);
  }

  private updateAnchor(): void {
    const [start] = this.location;
    const view = start && this.viewAt(start.index);
    if (!view) return;
    this.moved = false;
    this.anchor = this.createAnchor(view, start.mapping?.start);
  }

  current(): IframeView | null {
    return this.visible().pop() ?? null;
  }

  visible(): IframeView[] {
    return this.views.displayed().filter((view) => this.isVisible(view));
  }

  isVisible(view: IframeView): boolean {
    const screen = this.bounds();
    const position = view.position();
    // Less than a pixel is not seen, it comes from rounding
    return this.isVertical
      ? position.bottom > screen.top + 1 && position.top < screen.bottom - 1
      : position.right > screen.left + 1 && position.left < screen.right - 1;
  }

  onScroll(): void {
    if (!this.scroll.isMovedByReader || !this.views.length) return;
    this.scroll.expectAnything();
    this.moved = true;
    this.emitScroll(EVENTS.MANAGERS.SCROLL);
    this.awaitScrollEnd();
  }

  protected awaitScrollEnd(): void {
    clearTimeout(this.afterScrolled);
    this.afterScrolled = setTimeout(() => this.onScrollEnd(), SCROLL_END_DELAY);
  }

  private onScrollEnd(): void {
    // Selecting text or a focused link can scroll the box and leave it between two pages
    if (this.isPaginated && this.views.length) this.pager.show(this.pager.current);
    this.emitScroll(EVENTS.MANAGERS.SCROLLED);
  }

  protected emitScroll(event: string): void {
    this.emit(event, { top: this.scrollTop, left: this.scrollLeft });
  }

  getContents(): Contents[] {
    return contentsOf(this.views.all());
  }

  /** The chapters that wait are changed later, for the one on screen not to wait for them. */
  restyle(change: (contents: Contents) => void): void {
    this.getContents().forEach(change);
    this.preloader.restyle(change);
  }

  /** Measures the chapter on screen again after a change in its styles. */
  reflow(): void {
    if (!this.outdated) this.views.displayed().forEach((view) => view.reflow());
  }
}

function pointIn(section: Section, target?: string | number): string | undefined {
  return target === section.href || isNumber(target) ? undefined : (target as string | undefined);
}

export default DefaultViewManager;
