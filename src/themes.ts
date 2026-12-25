import type { Contents, StyleRules } from "./contents";

interface Theme {
  rules?: StyleRules;
  url?: string;
  serialized?: string;
}

interface Override {
  value: string | number;
  priority: boolean;
}

interface Host {
  /** Changes the chapters that are loaded, now or before they are seen. */
  restyle(change: (contents: Contents) => void): void;
  hooks: { content: { register(task: (contents: Contents) => unknown): void } };
}

/** Styles applied to every chapter: the "default" theme, the selected one, and single properties on top. */
export class Themes {
  _themes: Record<string, Theme> = { default: {} };
  _overrides: Record<string, Override> = {};
  _current = "default";

  constructor(public rendition?: Host) {
    rendition!.hooks.content.register(this.inject.bind(this));
    rendition!.hooks.content.register(this.overrides.bind(this));
  }

  /**
   * @example themes.register("light", "http://example.com/light.css")
   * @example themes.register("light", { body: { color: "purple" } })
   * @example themes.register({ light: {...}, dark: "http://example.com/dark.css" })
   */
  register(name?: string | Record<string, StyleRules | string>, theme?: string | StyleRules): void {
    if (!name) return;
    if (typeof name === "object") this.registerThemes(name);
    else if (theme === undefined) this.default(name);
    else if (typeof theme === "string") this.registerUrl(name, theme);
    else this.registerRules(name, theme);
  }

  /** Styles used with every theme. */
  default(theme?: string | StyleRules): void {
    if (theme) this.register("default", theme);
  }

  registerThemes(themes: Record<string, StyleRules | string>): void {
    for (const name of Object.keys(themes)) this.register(name, themes[name]);
  }

  registerCss(name: string, css: string): void {
    this.store(name, { serialized: css });
  }

  registerUrl(name: string, input: string): void {
    // Chapters have another base url
    this.store(name, { url: new URL(input, location.href).href });
  }

  registerRules(name: string, rules: StyleRules): void {
    this.store(name, { rules });
  }

  private store(name: string, theme: Theme): void {
    this._themes[name] = theme;
    if (name === "default" || name === this._current) this.update(name);
  }

  select(name: string): void {
    const previous = this._current;
    this._current = name;
    this.restyle((contents) => {
      if (previous !== name) {
        if (previous !== "default") contents.removeStylesheet(previous);
        contents.removeClass(previous);
      }
      this.add(name, contents);
      contents.addClass(name);
    });
  }

  /** Writes a theme again in the chapters that have it. */
  update(name: string): void {
    this.restyle((contents) => this.add(name, contents));
  }

  /** Hook: gives a new chapter its themes. Resolves when they are loaded. */
  inject(contents: Contents): Promise<unknown> {
    const names = new Set(["default", this._current]);
    if (names.size > 1) contents.addClass(this._current);
    return Promise.all([...names].map((name) => this.add(name, contents)));
  }

  /** Puts a theme in a chapter, in the place of what it had under that name. */
  add(name: string, contents: Contents): Promise<boolean> | boolean {
    if (!contents) return false;
    const { url, serialized, rules } = this._themes[name] ?? {};
    if (url) return contents.addStylesheet(url, name);
    const isWritten = serialized ? contents.addStylesheetCss(serialized, name) : !!rules && contents.addStylesheetRules(rules, name);
    if (!isWritten) contents.removeStylesheet(name);
    return isWritten;
  }

  /** Sets a property of the body, over the book and the themes. */
  override(name: string, value: string | number, priority?: boolean): void {
    this._overrides[name] = { value, priority: !!priority };
    this.restyle((contents) => contents.setStyles({ [name]: value }, priority));
  }

  removeOverride(name: string): void {
    delete this._overrides[name];
    this.restyle((contents) => contents.setStyles({ [name]: null }));
  }

  /** Hook: applies the overrides to a new chapter. */
  overrides(contents: Contents): void {
    for (const name in this._overrides) {
      const { value, priority } = this._overrides[name];
      contents.setStyles({ [name]: value }, priority);
    }
  }

  fontSize(size: string | number): void {
    this.override("font-size", size);
  }

  font(family: string): void {
    this.override("font-family", family, true);
  }

  private restyle(change: (contents: Contents) => void): void {
    this.rendition?.restyle(change);
  }

  destroy(): void {
    this.rendition = undefined;
    this._themes = {};
    this._overrides = {};
  }
}

export default Themes;
