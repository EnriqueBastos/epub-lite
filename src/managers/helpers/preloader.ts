import type { Contents } from "../../contents";
import type Section from "../../section";
import type { IframeView } from "../../views/iframe";
import type { DefaultViewManager } from "../default";
import { spreadOf, type SpreadPages } from "./spreads";

export interface PreparedSpread {
  views: IframeView[];
  ready: Promise<unknown>;
  isStale?: boolean;
  /** Styles that it does not have yet. */
  changes: Change[];
}

type Change = (contents: Contents) => void;

const IDLE_TIMEOUT = 1000;
const IDLE_FALLBACK_DELAY = 100;

export const contentsOf = (views: IframeView[]): Contents[] => views.flatMap((view) => view.contents ?? []);

/** Loads chapters out of sight, next to the one on screen, for them to be shown at once. */
export class Preloader {
  private spreads = new Map<number, PreparedSpread>();
  private currentRun?: object;

  constructor(private manager: DefaultViewManager) {}

  get views(): IframeView[] {
    return [...this.spreads.values()].flatMap((spread) => spread.views);
  }

  prepare(section: Section): PreparedSpread {
    const pages = this.pagesOf(section);
    return this.spreads.get(pages.sections[0].index) ?? this.load(pages);
  }

  release(spread: PreparedSpread): void {
    this.spreads.forEach((item, key) => item === spread && this.spreads.delete(key));
    applyChanges(spread);
  }

  keepOnly(sections: Section[]): void {
    const wanted = sections.map((section) => this.pagesOf(section).sections[0].index);
    [...this.spreads.keys()].filter((key) => !wanted.includes(key)).forEach((key) => this.discard(key));
  }

  markStale(): void {
    this.spreads.forEach((spread) => (spread.isStale = true));
  }

  restyle(change: Change): void {
    this.spreads.forEach(({ changes }) => changes.push(change));
    if (this.spreads.size) whenPainted(() => this.catchUp());
  }

  /** One chapter at a time, for the reader to be attended in between. Those that are loading catch up once they have. */
  private catchUp(): void {
    const behind = [...this.spreads.values()].find((spread) => spread.changes.length && isLoaded(spread));
    if (!behind) return;
    this.refresh(behind);
    whenIdle(() => this.catchUp());
  }

  refresh(spread: PreparedSpread): void {
    applyChanges(spread);
    if (!spread.isStale) return;
    spread.isStale = false;
    spread.views.forEach((view) => view.setLayout(this.manager.layout));
  }

  /** One after another, while the browser has nothing better to do. */
  preload(sections: Section[]): void {
    this.keepOnly(sections);
    const run = (this.currentRun = {});
    whenPainted(() => this.preloadNext(sections.slice(), run));
  }

  clear(): void {
    this.currentRun = undefined;
    this.keepOnly([]);
  }

  private async preloadNext(sections: Section[], run: object): Promise<void> {
    const section = sections.shift();
    if (!section || run !== this.currentRun) return;
    const spread = this.prepare(section);
    await spread.ready.then(() => this.refresh(spread), () => {});
    whenIdle(() => this.preloadNext(sections, run));
  }

  private pagesOf(section: Section): SpreadPages {
    const { layout, settings } = this.manager;
    const isPaired = layout.name === "pre-paginated" && layout.divisor > 1;
    return isPaired ? spreadOf(section, settings.direction) : { sections: [section], blankPages: 0 };
  }

  private load(pages: SpreadPages): PreparedSpread {
    const key = pages.sections[0].index;
    const views = this.createViews(pages);
    const spread: PreparedSpread = { views, changes: [], ready: Promise.all(views.map((view) => view.display(this.manager.request))) };
    this.spreads.set(key, spread);
    spread.ready.catch(() => this.spreads.get(key) === spread && this.discard(key));
    return spread;
  }

  private createViews({ sections, blankPages }: SpreadPages): IframeView[] {
    const { manager } = this;
    const sides = manager.settings.direction === "rtl" ? (["right", "left"] as const) : (["left", "right"] as const);
    return sections.map((section, i) => {
      const view = manager.createView(section, i ? 0 : blankPages, sections.length > 1 ? sides[i] : undefined);
      view.park?.(true);
      manager.container.appendChild(view.element);
      return view;
    });
  }

  private discard(key: number): void {
    const { views } = this.spreads.get(key)!;
    this.spreads.delete(key);
    views.forEach((view) => this.manager.views.destroy(view));
    this.manager.unload(views);
  }
}

const isLoaded = ({ views }: PreparedSpread): boolean => views.every((view) => view.displayed);

function applyChanges(spread: PreparedSpread): void {
  const changes = spread.changes.splice(0);
  if (!changes.length) return;
  spread.isStale = true;
  contentsOf(spread.views).forEach((contents) => changes.forEach((change) => change(contents)));
}

/** A fast browser is also idle right before it paints, and the reader would wait for the task. */
const whenPainted = (task: () => void): void => void requestAnimationFrame(() => setTimeout(() => whenIdle(task)));

function whenIdle(task: () => void): void {
  if (typeof requestIdleCallback === "function") requestIdleCallback(task, { timeout: IDLE_TIMEOUT });
  else setTimeout(task, IDLE_FALLBACK_DELAY);
}
