import type { Length } from "../managers/helpers/stage";

export interface RenditionOptions {
  width?: Length;
  height?: Length;
  /** Elements with this class are left out of the CFIs. */
  ignoreClass?: string;
  /** "default", "continuous", a class or an instance. */
  manager?: string | Function | object;
  view?: string | Function;
  /** "auto", "paginated", "scrolled", "scrolled-doc" or "scrolled-continuous". */
  flow?: string | null;
  /** "reflowable" or "pre-paginated", whatever the book says. */
  layout?: string | null;
  /** "none", "always" or "auto": two pages if there are `minSpreadWidth` pixels. */
  spread?: string | null;
  minSpreadWidth?: number;
  /** Pixels between columns. */
  gap?: number;
  /** URL of a style sheet to add to each chapter. */
  stylesheet?: string | null;
  /** URL of a script to add to each chapter; it needs `allowScriptedContent`. */
  script?: string | null;
  resizeOnOrientationChange?: boolean;
  infinite?: boolean;
  overflow?: string;
  snap?: boolean | object;
  defaultDirection?: string;
  direction?: string;
  orientation?: string;
  allowScriptedContent?: boolean;
  allowPopups?: boolean;
  /** Load the chapters next to the current one ahead of time. Default: true. */
  preload?: boolean;
  [key: string]: any;
}

export interface DisplayedLocation {
  index: number;
  href: string;
  cfi: string;
  location: number;
  percentage: number;
  page?: string | number;
  displayed: {
    page: number;
    total: number;
  };
}

export interface Location {
  start: DisplayedLocation;
  end: DisplayedLocation;
  atStart: boolean;
  atEnd: boolean;
}

export const DEFAULT_OPTIONS: RenditionOptions = {
  ignoreClass: "",
  manager: "default",
  view: "iframe",
  minSpreadWidth: 800,
  resizeOnOrientationChange: true,
  defaultDirection: "ltr",
  preload: true,
};
