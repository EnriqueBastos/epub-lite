import type { StagedManager } from "../staged";

export interface Offset {
  left: number;
  top: number;
}

/** Turns pages into offsets, always from the page number: adding to an offset that the screen rounds would drift. */
export class Pager {
  constructor(private manager: StagedManager) {}

  get count(): number {
    const { manager } = this;
    if (manager.layout.name === "pre-paginated") return 1;
    const length = manager.views.all().reduce((sum, view) => sum + manager.viewLength(view), 0);
    return Math.max(1, Math.round(length / this.pageLength));
  }

  get current(): number {
    const { scroller, isVertical } = this.manager;
    return Math.round((isVertical ? scroller.scrollTop : Math.abs(scroller.scrollLeft)) / this.pageLength);
  }

  has(page: number): boolean {
    return page >= 0 && page < this.count;
  }

  show(page: number): void {
    const { manager } = this;
    const offset = Math.min(Math.max(page, 0), this.count - 1) * this.pageLength;
    if (manager.isVertical) manager.scrollTo(0, offset, true);
    else manager.scrollTo(manager.isRightToLeft ? -offset : offset, 0, true);
  }

  pageAt({ left, top }: Offset, viewWidth: number): number {
    const { isVertical, isRightToLeft } = this.manager;
    if (!isVertical && isRightToLeft) return Math.ceil((viewWidth - left) / this.pageLength) - 1;
    return Math.floor(((isVertical ? top : left) + 1) / this.pageLength);
  }

  private get pageLength(): number {
    const { layout, isVertical } = this.manager;
    return isVertical ? layout.height : layout.delta;
  }
}
