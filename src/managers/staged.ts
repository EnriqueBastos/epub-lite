import type Layout from "../layout";
import Mapping from "../mapping";
import { EVENTS } from "../utils/constants";
import { Emitter } from "../utils/emitter";
import type { Queue } from "../utils/queue";
import type Section from "../section";
import type { IframeView, ViewSettings } from "../views/iframe";
import { Pager } from "./helpers/pager";
import { ScrollTracker } from "./helpers/scroll";
import { Stage, type Length, type Size } from "./helpers/stage";
import { Views } from "./helpers/views";

export interface ManagerOptions {
  view: new (section: Section, settings: ViewSettings) => IframeView;
  request: (url: string) => Promise<any>;
  queue?: Queue;
  settings: Record<string, any>;
  onContents?: ViewSettings["onContents"];
  /** Called when no view uses a section any more. */
  onUnload?: (section: Section) => void;
}

/** Some browsers give the old size for a while after the device is turned. */
const ORIENTATION_DELAY = 500;

/** The box that a manager shows its views in: its size, layout, direction and scroll. */
export abstract class StagedManager extends Emitter {
  name = "default";
  settings: Record<string, any>;
  viewSettings: ViewSettings;
  stage!: Stage;
  container!: HTMLElement;
  views = new Views();
  layout!: Layout;
  mapping!: Mapping;
  isPaginated = true;
  overflow?: string;
  writingMode?: string;
  /** The flow or the direction changed: what is on screen has to be loaded again, and stays until then. */
  outdated = false;
  pager = new Pager(this);

  protected rendered = false;
  protected scroll = new ScrollTracker(this);
  private stageSize?: Size;
  private orientationTimeout?: ReturnType<typeof setTimeout>;

  constructor({ settings, onContents }: ManagerOptions) {
    super();
    this.settings = { flow: "scrolled", ignoreClass: "", ...settings };
    const { flow, ignoreClass, allowScriptedContent, allowPopups } = this.settings;
    this.viewSettings = {
      flow, ignoreClass, allowScriptedContent, allowPopups, onContents, width: 0, height: 0, forceEvenPages: true,
    };
  }

  abstract onScroll(): void;
  protected abstract preload(): void;
  abstract invalidate(): void;

  get isVertical(): boolean {
    return this.settings.axis === "vertical";
  }

  viewLength(view: IframeView): number {
    return this.isVertical ? view.height() : view.width();
  }

  get isRightToLeft(): boolean {
    return this.settings.direction === "rtl";
  }

  /** The box, or the window for a scrolled book in the body. */
  get scroller(): Element {
    return this.overflow === "visible" ? document.scrollingElement ?? document.documentElement : this.container;
  }

  get scrollTop(): number {
    return this.scroller.scrollTop;
  }

  get scrollLeft(): number {
    return this.scroller.scrollLeft;
  }

  render(element: Element | string, size: { width?: Length; height?: Length } = {}): void {
    const { settings } = this;
    this.stage = new Stage({ ...size, axis: settings.axis, direction: settings.direction });
    const target = this.stage.attachTo(element);
    settings.fullsize ??= /^(body|html)$/i.test(target.tagName);
    this.views.container = this.container = this.stage.container;
    this.applyStage();
    this.rendered = true;
    this.updateLayout();
    this.listen();
  }

  isRendered(): boolean {
    return this.rendered;
  }

  private listen(): void {
    const { stage, container } = this;
    const options = { passive: true, signal: stage.signal };
    stage.onResize(() => this.resize());
    stage.onOrientationChange(() => this.onOrientationChange());
    container.addEventListener("scroll", () => this.onScroll(), options);
    if (this.settings.fullsize) window.addEventListener("scroll", () => this.onScroll(), options);
  }

  destroy(): void {
    clearTimeout(this.orientationTimeout);
    this.rendered = false;
    this.stage?.destroy();
  }

  bounds(): ReturnType<Stage["bounds"]> {
    return this.stage.bounds();
  }

  /** `silent`: not a move of the reader. */
  scrollBy(x: number, y: number, silent?: boolean): void {
    const { scrollLeft, scrollTop } = this.scroller;
    this.scrollTo(scrollLeft + (this.isRightToLeft ? -x : x), scrollTop + y, silent);
  }

  scrollTo(x: number, y: number, silent?: boolean): void {
    const { scroller } = this;
    scroller.scrollLeft = x;
    scroller.scrollTop = y;
    if (silent) this.scroll.expectHere();
    else this.scroll.expectAnything();
  }

  scrollToStart(): void {
    // Vertical lines that go from right to left in a book that says nothing about its direction
    const startsAtTheRight = !this.isRightToLeft && !this.isVertical && this.writingMode === "vertical-rl";
    this.scrollTo(startsAtTheRight ? this.container.scrollWidth : 0, 0, true);
  }

  onOrientationChange(): void {
    clearTimeout(this.orientationTimeout);
    this.orientationTimeout = setTimeout(() => {
      if (this.settings.resizeOnOrientationChange !== false) this.resize();
      this.emit(EVENTS.MANAGERS.ORIENTATION_CHANGE, (window as any).orientation);
    }, ORIENTATION_DELAY);
  }

  resize(width?: Length, height?: Length, epubcfi?: string): void {
    if (!this.stage) return;
    const wasHidden = this.stage.hidden;
    const size = this.stage.size(width, height);
    if (this.stage.hidden || (!wasHidden && this.hasSize(size))) return;
    this.beforeResize(epubcfi);
    this.layOutAgain();
    this.emit(EVENTS.MANAGERS.RESIZED, { width: size.width, height: size.height }, epubcfi);
  }

  protected beforeResize(_epubcfi?: string): void {}

  private hasSize({ width, height }: Size): boolean {
    return this.stageSize?.width === width && this.stageSize.height === height;
  }

  private layOutAgain(): void {
    const { divisor } = this.layout;
    this.updateLayout();
    const arePagesPairedAgain = this.layout.name === "pre-paginated" && this.layout.divisor !== divisor;
    if (arePagesPairedAgain) this.invalidate();
    else this.preload();
  }

  applyLayout(layout: Layout): void {
    this.layout = layout;
    this.updateLayout();
  }

  updateLayout(): void {
    if (!this.stage || !this.layout) return;
    const { width, height } = (this.stageSize = this.stage.size());
    this.layout.calculate(width, height, this.isPaginated ? this.settings.gap : undefined);
    this.viewSettings.width = this.layout.width;
    this.viewSettings.height = this.layout.height;
    this.setLayout(this.layout);
  }

  setLayout(layout: Layout): void {
    this.viewSettings.layout = layout;
    this.updateMapping();
    if (!this.outdated) this.views.forEach((view) => view.setLayout(layout));
  }

  updateWritingMode(mode: string): void {
    this.writingMode = mode;
  }

  updateAxis(axis: string): void {
    if (axis === this.settings.axis) return;
    this.settings.axis = this.viewSettings.axis = axis;
    if (!this.outdated) this.stage?.axis(axis);
    if (!this.layout) return;
    this.layout.spread(this.isVertical ? "none" : this.layout.settings.spread || "auto");
    this.updateMapping();
  }

  updateFlow(flow: string, scrolledOverflow = "auto"): void {
    this.isPaginated = flow === "paginated" || flow === "auto";
    this.viewSettings.flow = this.isPaginated ? "paginated" : "scrolled";
    this.updateAxis(this.isPaginated ? "horizontal" : "vertical");
    this.overflow = this.settings.overflow ?? (this.isPaginated ? "hidden" : scrolledOverflow);
    if (!this.outdated) this.applyStage();
    this.updateLayout();
  }

  direction(dir = "ltr"): void {
    this.settings.direction = this.viewSettings.direction = dir;
    if (!this.outdated) this.applyStage();
    this.updateLayout();
  }

  protected applyStage(): void {
    if (!this.stage) return;
    const { fullsize, overflow, axis, direction = "ltr" } = this.settings;
    // A scrolled book in the body scrolls with the page
    if (fullsize && !overflow) this.overflow = this.isPaginated ? "hidden" : "visible";
    this.stage.axis(axis);
    this.stage.direction(direction);
    if (this.overflow) this.stage.overflow(this.overflow);
  }

  private updateMapping(): void {
    this.mapping = new Mapping(this.layout.props, this.settings.direction, this.settings.axis);
  }
}
