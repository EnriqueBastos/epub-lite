import type { Contents } from "./contents";
import { applyBaseStyles } from "./layout/basestyles";
import { EVENTS } from "./utils/constants";
import { Emitter } from "./utils/emitter";

export { applyBaseStyles } from "./layout/basestyles";

export interface LayoutOptions {
  layout?: string;
  spread?: string | boolean;
  minSpreadWidth?: number;
  evenSpreads?: boolean;
  flow?: string;
  direction?: string;
  [name: string]: any;
}

export interface LayoutProps {
  name: string;
  spread: boolean;
  flow: string;
  width: number;
  height: number;
  spreadWidth: number;
  pageWidth: number;
  delta: number;
  columnWidth: number;
  gap: number;
  divisor: number;
}

const simplify = (flow?: string): string => (flow?.startsWith("scrolled") ? "scrolled" : "paginated");

/** An even number, for its halves to be whole. */
const defaultGap = (width: number): number => 2 * Math.floor(width / 24);

function gapFor(isPaginated: boolean, width: number, gap = -1): number {
  if (!isPaginated) return Math.max(0, gap);
  return gap >= 0 ? Math.round(gap) : defaultGap(width);
}

/** Turns the size of the stage into sizes of pages and columns. Emits `updated` (props, changed). */
export class Layout extends Emitter {
  name: string;
  width = 0;
  height = 0;
  spreadWidth = 0;
  pageWidth = 0;
  delta = 0;
  columnWidth = 0;
  gap = 0;
  divisor = 1;
  props: LayoutProps;

  _spread: boolean;
  _flow: string;
  _minSpreadWidth: number;
  _evenSpreads: boolean;

  constructor(public settings: LayoutOptions = {}) {
    super();
    this.name = settings.layout || "reflowable";
    this._spread = settings.spread !== "none";
    this._minSpreadWidth = settings.minSpreadWidth || 800;
    this._evenSpreads = settings.evenSpreads || false;
    this._flow = simplify(settings.flow);
    this.props = {
      name: this.name, spread: this._spread, flow: this._flow,
      width: 0, height: 0, spreadWidth: 0, pageWidth: 0, delta: 0, columnWidth: 0, gap: 0, divisor: 1,
    };
  }

  flow(flow?: string): string {
    if (flow !== undefined) {
      this._flow = simplify(flow);
      this.update({ flow: this._flow });
    }
    return this._flow;
  }

  spread(spread?: string | boolean, min?: number): boolean {
    if (spread) {
      this._spread = spread !== "none";
      this.update({ spread: this._spread });
    }
    if (min! >= 0) this._minSpreadWidth = min!;
    return this._spread;
  }

  calculate(stageWidth: number, height: number, _gap?: number): void {
    const isPaginated = this._flow === "paginated";
    const isFixed = this.name === "pre-paginated";
    // Browsers round lengths to 1/64px: with whole numbers page 200 is exactly where 200 * delta says
    const width = isPaginated ? Math.floor(stageWidth) : stageWidth;
    const divisor = this._spread && stageWidth >= this._minSpreadWidth ? 2 : 1;
    const gap = isFixed ? 0 : gapFor(isPaginated, width, _gap);
    const pageWidth = width / divisor;
    const columnWidth = divisor > 1 ? pageWidth - gap : width;
    const delta = isFixed ? pageWidth : width;
    const sizes = { width: delta, height, spreadWidth: columnWidth * divisor + gap, pageWidth, delta, columnWidth, gap, divisor };
    Object.assign(this, sizes);
    this.update(sizes);
  }

  /** Applies the layout to a chapter. */
  format(contents: Contents, section?: any, axis?: string): void {
    axis ??= contents.writingMode().startsWith("vertical") ? "horizontal" : "vertical";
    if (this.name === "pre-paginated") {
      contents.fit(this.columnWidth, this.height, section, this.divisor === 1);
      contents.setBaseStyles(":where(body){margin:0}");
      return;
    }
    if (this._flow === "paginated") {
      contents.columns(this.width, this.height, this.columnWidth, this.gap, this.settings.direction);
    } else if (axis === "horizontal") {
      contents.size(null, this.height);
    } else {
      contents.size(this.width, null);
    }
    applyBaseStyles(contents, this);
  }

  /** Pages and spreads in a chapter of a given length. */
  count(totalLength: number, pageLength?: number): { spreads: number; pages: number } {
    if (this.name === "pre-paginated") return { spreads: 1, pages: 1 };
    const paginated = this._flow === "paginated";
    const spreads = Math.ceil(totalLength / (pageLength || (paginated ? this.delta : this.height)));
    return { spreads, pages: paginated ? spreads * this.divisor : spreads };
  }

  private update(props: Partial<LayoutProps>): void {
    const changed = Object.fromEntries(
      Object.entries(props).filter(([name, value]) => this.props[name as keyof LayoutProps] !== value),
    );
    if (!Object.keys(changed).length) return;
    Object.assign(this.props, changed);
    this.emit(EVENTS.LAYOUT.UPDATED, this.props, changed);
  }
}

export default Layout;
