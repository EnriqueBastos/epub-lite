const FEATURES = ["dom-manipulation", "layout-changes", "touch-events", "mouse-events", "keyboard-events"];

export interface ReadingSystem {
  name: string;
  version: string;
  layoutStyle: string;
  hasFeature(feature: string): boolean;
}

export const readingSystem = (name: string, version: string, layoutStyle: string): ReadingSystem => ({
  name, version, layoutStyle, hasFeature: (feature) => FEATURES.includes(feature),
});

/** Scripts of the book look for it in their own window; epub.js puts it in the one of the page. */
export function publish(system: ReadingSystem, bookWindow: Window): void {
  for (const { navigator } of [window, bookWindow]) Object.assign(navigator, { epubReadingSystem: system });
}
