import type { StagedManager } from "../staged";

/** Tells the scrolls of the reader from the ones of the manager. */
export class ScrollTracker {
  private expected?: string;

  constructor(private manager: StagedManager) {}

  get isMovedByReader(): boolean {
    return this.position !== this.expected;
  }

  /** The event of a scroll comes a frame after it. */
  get isEventPending(): boolean {
    return !this.manager.isPaginated && !!this.expected && this.isMovedByReader && !this.isAtTheEnd;
  }

  expectHere(): void {
    this.expected = this.position;
  }

  expectAnything(): void {
    this.expected = undefined;
  }

  acknowledge(): void {
    this.expected ??= this.position;
  }

  private get position(): string {
    const { scrollLeft, scrollTop } = this.manager.scroller;
    return `${scrollLeft},${scrollTop}`;
  }

  // Where the browser leaves the scroll of a chapter that gets shorter
  private get isAtTheEnd(): boolean {
    const { scrollTop, scrollLeft, scrollHeight, scrollWidth, clientHeight, clientWidth } = this.manager.scroller;
    return this.manager.isVertical
      ? scrollTop >= scrollHeight - clientHeight - 1
      : Math.abs(scrollLeft) >= scrollWidth - clientWidth - 1;
  }
}
