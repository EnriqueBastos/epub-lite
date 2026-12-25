import type Contents from "../../contents";
import type Section from "../../section";
import { EVENTS } from "../../utils/constants";
import type { IframeView } from "../../views/iframe";
import type { DefaultViewManager } from "../default";
import { adjacent, type Way } from "../helpers/spreads";
import { keepStill, lengthBeyond, screenLength, startOf } from "./geometry";

/** Pixels that there have to be around the screen, if the screen is not longer. */
const LEAST_AHEAD = 500;
/** A reader who never stops scrolling must not gather the whole book. */
const MOST_VIEWS = 6;

interface Missing {
  section: Section;
  way: Way;
}

/** Loads the chapters that come to the screen, and removes the ones that are far from it. */
export class Filler {
  isScrolling = false;
  private pending?: IframeView;
  private broken = new Set<Section>();

  constructor(private manager: DefaultViewManager) {}

  /** Of the chapter that is loading. */
  get contents(): Contents[] {
    const contents = this.pending?.contents;
    return contents ? [contents] : [];
  }

  async fill(isWanted: () => boolean, ahead = this.lengthAhead): Promise<void> {
    while (isWanted()) {
      const missing = this.findMissing(ahead);
      if (!missing) return;
      await this.join(missing);
    }
  }

  /** Removes the chapters far from the screen. */
  trim(): void {
    const { manager } = this;
    if (!isShown(manager)) return;
    const { views } = manager;
    const far = 2 * this.lengthAhead;
    while (views.length > 1 && startOf(manager, views.get(1)) < -far) this.erase(views.first());
    while (views.length > 1 && startOf(manager, views.last()) > screenLength(manager) + far) this.erase(views.last());
  }

  erase(view: IframeView): void {
    const { manager } = this;
    const { views } = manager;
    const remove = () => views.remove(view);
    manager.emit(EVENTS.MANAGERS.REMOVED, view);
    const reference = views.displayed().find((other) => other !== view);
    if (reference) keepStill(manager, reference, remove);
    else remove();
    manager.unload([view]);
  }

  private get lengthAhead(): number {
    return Math.max(LEAST_AHEAD, isShown(this.manager) ? screenLength(this.manager) : 0);
  }

  private findMissing(ahead: number): Missing | undefined {
    if (!isShown(this.manager)) return undefined;
    // Adding something before the text stops the inertia of a scroll in some browsers: not before it is needed
    const before = this.isScrolling ? Math.min(ahead, screenLength(this.manager) / 2) : ahead;
    return this.missingAt(1, ahead) ?? this.missingAt(-1, before);
  }

  private missingAt(way: Way, length: number): Missing | undefined {
    const section = lengthBeyond(this.manager, way) < length - 1 && this.neighbour(way);
    return section ? { section, way } : undefined;
  }

  private neighbour(way: Way): Section | undefined {
    let section = edgeView(this.manager, way) && adjacent(edgeView(this.manager, way).section, way);
    while (section && this.broken.has(section)) section = adjacent(section, way);
    return section;
  }

  private async join({ section, way }: Missing): Promise<void> {
    const { manager } = this;
    const view = await this.loadParked({ section, way });
    // The reader may be somewhere else by now
    if (view.displayed && isShown(manager) && this.neighbour(way) === section) return this.place(view, way);
    manager.views.destroy(view);
    manager.unload([view]);
  }

  /** Out of sight, until its size is known. */
  private async loadParked({ section, way }: Missing): Promise<IframeView> {
    const { manager } = this;
    const view = (this.pending = manager.createView(section));
    view.park(true);
    manager.container[way > 0 ? "append" : "prepend"](view.element);
    await view.display(manager.request).catch((error) => {
      this.broken.add(section);
      if (manager.isRendered()) manager.emit(EVENTS.VIEWS.LOAD_ERROR, error, section);
    });
    this.pending = undefined;
    return view;
  }

  /** Puts a chapter next to the others without moving them. */
  private place(view: IframeView, way: Way): void {
    const { manager } = this;
    if (isOutOfDate(view, manager)) view.setLayout(manager.layout);
    keepStill(manager, edgeView(manager, way), () => {
      manager.views.all()[way > 0 ? "push" : "unshift"](view);
      view.park(false);
    });
    view.show();
    manager.afterDisplayed(view);
    if (manager.views.length > MOST_VIEWS) this.trim();
  }
}

const edgeView = ({ views }: DefaultViewManager, way: Way): IframeView => (way > 0 ? views.last() : views.first());

const isShown = (manager: DefaultViewManager): boolean =>
  manager.isRendered() && !manager.outdated && !manager.stage.hidden && manager.views.length > 0;

const isOutOfDate = ({ settings }: IframeView, { viewSettings }: DefaultViewManager): boolean =>
  settings.width !== viewSettings.width || settings.height !== viewSettings.height;
