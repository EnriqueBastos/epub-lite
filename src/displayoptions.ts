import { qsa } from "./utils/dom";

/** Reads META-INF/com.apple.ibooks.display-options.xml, where some fixed-layout books say so. */
export class DisplayOptions {
  interactive = "";
  fixedLayout = "";
  openToSpread = "";
  orientationLock = "";

  constructor(displayOptionsDocument?: Document) {
    if (displayOptionsDocument) this.parse(displayOptionsDocument);
  }

  parse(displayOptionsDocument: Document): this {
    for (const option of qsa(displayOptionsDocument, "display_options option")) {
      // "fixed-layout" is `fixedLayout`
      const name = option.getAttribute("name")?.replace(/-(\w)/g, (_, letter) => letter.toUpperCase()) as "fixedLayout";
      if (typeof this[name] === "string") this[name] = option.textContent ?? "";
    }
    return this;
  }

  destroy(): void {}
}
