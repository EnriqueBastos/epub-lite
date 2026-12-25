import type Section from "../../section";
import type { IframeView } from "../../views/iframe";

/** The views on screen, in reading order. */
export class Views {
  container?: HTMLElement;
  private _views: IframeView[] = [];

  get length(): number {
    return this._views.length;
  }

  all(): IframeView[] {
    return this._views;
  }

  first(): IframeView {
    return this._views[0];
  }

  last(): IframeView {
    return this._views[this._views.length - 1];
  }

  get(index: number): IframeView {
    return this._views[index];
  }

  indexOf(view: IframeView): number {
    return this._views.indexOf(view);
  }

  forEach(callback: (view: IframeView, index: number, all: IframeView[]) => void): void {
    this._views.forEach(callback);
  }

  find(section: Section): IframeView | undefined {
    return this.displayed().find((view) => view.index === section.index);
  }

  displayed(): IframeView[] {
    return this._views.filter((view) => view.displayed);
  }

  /** Takes in views that already are in the container: moving an iframe would reload it. */
  adopt(...views: IframeView[]): void {
    this._views.push(...views);
  }

  remove(view: IframeView): void {
    const index = this._views.indexOf(view);
    if (index > -1) this._views.splice(index, 1);
    this.destroy(view);
  }

  destroy(view: IframeView): void {
    view.destroy();
    view.element.remove();
  }

  clear(): void {
    this._views.splice(0).forEach((view) => this.destroy(view));
  }

  show(): void {
    this.displayed().forEach((view) => view.show());
  }
}

export default Views;
