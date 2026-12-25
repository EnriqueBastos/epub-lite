import type { Rendition } from "../rendition";
import { EVENTS } from "../utils/constants";
import type { Location } from "./types";

/** Tells the application where the reader is. */
export class LocationReporter {
  private isReflowReportQueued = false;

  constructor(private rendition: Rendition) {}

  async report(): Promise<void> {
    const location = await this.rendition.currentLocation();
    if (location?.start) this.announce(location);
  }

  async reportIfChanged(): Promise<void> {
    const location = await this.rendition.currentLocation();
    const isNew = JSON.stringify(location) !== JSON.stringify(this.rendition.location);
    if (location?.start && isNew) this.announce(location);
  }

  /** Once, however many times the text on screen has moved. */
  queueReflowReport(): void {
    if (this.isReflowReportQueued) return;
    this.isReflowReportQueued = true;
    void this.rendition.q.enqueue(() => {
      this.isReflowReportQueued = false;
      return this.reportIfChanged();
    });
  }

  private announce(location: Location): void {
    const { rendition } = this;
    const { start, end } = location;
    rendition.location = location;
    rendition.emit(EVENTS.RENDITION.LOCATION_CHANGED, {
      index: start.index, href: start.href, start: start.cfi, end: end.cfi, percentage: start.percentage,
    });
    rendition.emit(EVENTS.RENDITION.RELOCATED, location);
  }
}
