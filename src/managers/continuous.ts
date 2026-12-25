import type Contents from "../contents";
import type Section from "../section";
import { EVENTS } from "../utils/constants";
import type { IframeView, ViewSize } from "../views/iframe";
import { Filler } from "./continuous/filler";
import { advance, endOf, isBetweenPages, lengthBeyond, lengthTo, misalignment, reveal, screenLength, startOf, turnLength } from "./continuous/geometry";
import { createAnchor, showAnchor } from "./continuous/place";
import { DefaultViewManager, type ManagerOptions, type ViewLocation } from "./default";
import type { Anchor } from "./helpers/anchor";
import type { Offset } from "./helpers/pager";
import { Snap } from "./helpers/snap";
import type { Way } from "./helpers/spreads";

/** How long without scrolling before the chapters that are far away are removed. */
const IDLE = 250;
const SCROLL_END_DELAY = 40;
const SNAP_DELAY = 160;
/** How many times a page that is still between two is given more time to snap. */
const SNAP_WAITS = 8;

/**
 * Shows the chapters one after another, in pages or scrolled, and loads them before the reader gets there. Only the ones
 * near the screen are kept.
 */
export class ContinuousViewManager extends DefaultViewManager {
  override name = "continuous";
  snapper?: Snap;
  private filler = new Filler(this);
  private frame = 0;
  private idle?: ReturnType<typeof setTimeout>;
  /** Calls to `display` that have not finished. */
  private showing = 0;
  /** What the last page turn lacked to be whole, at the end of the book: going back has to discount it. */
  private lack = 0;

  constructor(options: ManagerOptions) {
    super(options);
    // The places where a spread stops are counted from the start of each chapter
    this.viewSettings.forceEvenPages = !!this.settings.snap;
  }

  override render(...args: Parameters<DefaultViewManager["render"]>): void {
    super.render(...args);
    // Browsers that do this by themselves would move the text twice when a chapter comes before it
    this.container.style.setProperty("overflow-anchor", "none");
    this.updateSnap();
  }

  override destroy(): void {
    clearTimeout(this.idle);
    cancelAnimationFrame(this.frame);
    this.snapper?.destroy();
    super.destroy();
  }

  override async display(section: Section, target?: string | number): Promise<void> {
    this.showing++;
    this.lack = 0;
    await super.display(section, target).finally(() => this.showing--);
    // Until the screen is full; the rest can wait
    await this.fill(0);
    void this.fill();
  }

  protected override preload(): void {
    // A resize while the first chapter loads would discard it
    if (!this.showing) super.preload();
    void this.fill();
  }

  /** Loads chapters until there is enough around the screen. */
  fill(ahead?: number): Promise<void> {
    return this.q.enqueue(() => {
      const { turn } = this;
      return this.filler.fill(() => turn === this.turn, ahead);
    });
  }

  check(): Promise<void> {
    return this.fill();
  }

  trim(): void {
    this.filler.trim();
  }

  erase(view: IframeView): void {
    this.filler.erase(view);
  }

  override restyle(change: (contents: Contents) => void): void {
    super.restyle(change);
    this.filler.contents.forEach(change);
  }

  override next(): Promise<void> {
    return this.turnPage(1);
  }

  override prev(): Promise<void> {
    return this.turnPage(-1);
  }

  private async turnPage(way: Way): Promise<void> {
    if (!this.views.length) return;
    const length = turnLength(this);
    if (lengthBeyond(this, way) < length) await this.fill(length);
    if (!this.views.length) return;
    const missing = way > 0 ? length - lengthBeyond(this, way) : 0;
    const distance = way > 0 ? length : this.lack - length;
    const isAtTheEnd = missing >= length;
    if (!isAtTheEnd) this.lack = Math.max(0, missing);
    this.moved = true;
    advance(this, distance + misalignment(this));
    this.settle();
    void this.fill();
  }

  override moveTo(offset: Offset): void {
    const view = this.visible()[0] ?? this.views.first();
    if (view) reveal(this, view, lengthTo(this, view, offset));
  }

  protected override createAnchor(view: IframeView, target?: string): Anchor {
    return createAnchor(this, view, target);
  }

  protected override showAnchor(view: IframeView, anchor: Anchor): void {
    showAnchor(this, view, anchor);
  }

  protected override locate(view: IframeView): ViewLocation {
    const location = super.locate(view);
    // The next chapter can start in the same spread: there is no blank page to count
    if (this.isPaginated && !this.isVertical && this.layout.name !== "pre-paginated") {
      location.totalPages = Math.max(1, Math.round(view.width() / this.layout.pageWidth));
    }
    return location;
  }

  protected override awaitScrollEnd(): void {
    this.filler.isScrolling = true;
    this.lack = 0;
    this.awaitRest(SNAP_WAITS);
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.q.length()) void this.fill();
    });
    this.settle();
  }

  /** Tells where the reader stops; a finger that rests, or a page about to snap, is not that. */
  private awaitRest(waits: number): void {
    clearTimeout(this.afterScrolled);
    this.afterScrolled = setTimeout(() => {
      const isSnapping = this.snapper && this.views.length && isBetweenPages(this);
      if (isSnapping && waits) this.awaitRest(waits - 1);
      else this.emitScroll(EVENTS.MANAGERS.SCROLLED);
    }, this.settings.afterScrolledTimeout ?? (this.snapper ? SNAP_DELAY : SCROLL_END_DELAY));
  }

  private settle(): void {
    clearTimeout(this.idle);
    this.idle = setTimeout(() => {
      this.filler.isScrolling = false;
      this.trim();
      void this.fill();
    }, IDLE);
  }

  override afterResized(view: IframeView, size: ViewSize): void {
    this.keepPlace(view, this.isVertical ? size.heightDelta : size.widthDelta);
    const isAfterScreen = startOf(this, view) >= screenLength(this);
    // Nothing that the reader sees has moved
    if (isAfterScreen) this.snapper?.update();
    else super.afterResized(view, size);
  }

  /** A chapter that changes size before the screen must not push what is on it. */
  private keepPlace(view: IframeView, delta: number): void {
    const wasBeforeScreen = endOf(this, view) <= delta;
    if (this.moved && delta && wasBeforeScreen) advance(this, delta);
  }

  override updateFlow(flow: string, scrolledOverflow = "scroll"): void {
    const isPaginated = flow === "paginated" || flow === "auto";
    // To be moved with the finger
    if (this.settings.snap) this.settings.overflow = isPaginated ? "auto" : undefined;
    super.updateFlow(flow, scrolledOverflow);
    this.updateSnap();
  }

  private updateSnap(): void {
    this.snapper?.destroy();
    this.snapper = this.settings.snap && this.isPaginated && this.container ? new Snap(this) : undefined;
  }
}

export default ContinuousViewManager;
