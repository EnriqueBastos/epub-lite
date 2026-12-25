import type { Styles } from "./pages";

/** Styles written in the body: the ones of the layout, which change with it, and over them the ones that were asked for. */
export class BodyStyles {
  private layout: Styles = {};
  private own: Styles = {};

  constructor(private style: CSSStyleDeclaration) {}

  setLayout(styles: Styles): void {
    this.erase(this.layout);
    this.layout = styles;
    this.writeAll();
  }

  /** An empty value removes the style, and brings back the one of the layout. */
  set(styles: Styles): void {
    this.erase(styles);
    Object.assign(this.own, styles);
    this.writeAll();
  }

  private erase(styles: Styles): void {
    for (const name in styles) this.style.removeProperty(name);
  }

  private writeAll(): void {
    for (const [name, style] of [...Object.entries(this.layout), ...Object.entries(this.own)]) {
      const [value, priority] = style.split(" !");
      if (value) this.style.setProperty(name, value, priority);
    }
  }
}
