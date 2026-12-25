import type { Book } from "../book";
import type { Contents, StyleRules } from "../contents";
import type { Location, Rendition, RenditionOptions } from "../rendition";
import type { Section } from "../section";
import type { BookInput, BookOptions } from "../types";
import type { IframeView } from "../views/iframe";

export interface EpubViewerProperties {
  /** Address of the book, or its bytes. Another one takes the place of the book on screen. */
  src?: BookInput | null;
  /**
   * Where to go: a CFI, the href or the index of a chapter, or a part of the book between 0 and 1, both excluded.
   * Reading it gives the CFI of the page on screen.
   */
  location?: string | number | null;
  /** "auto", "paginated", "scrolled" or "scrolled-doc". */
  flow?: string | null;
  /** "none", or "auto" for two pages when there is room. */
  spread?: string | null;
  /** "default", "continuous" or a class. */
  manager?: string | Function | null;
  /** Any CSS size: "120%", "18px". */
  fontSize?: string | null;
  /** Styles for every chapter: rules such as `{ body: { color: "purple" } }`, or the address of a style sheet. */
  theme?: string | StyleRules | null;
  /** Everything else that `ePub()` and `renderTo()` take. Read when a book is opened. */
  options?: BookOptions & RenditionOptions;
}

export interface EpubViewerEventDetails {
  /** The book is open, with its table of contents. */
  ready: { book: Book; rendition: Rendition };
  /** Another page is on screen. */
  relocated: Location;
  /** A chapter has been added to the screen. */
  rendered: { section: Section; view: IframeView };
  /** The reader has selected text. */
  selected: { cfiRange: string; contents: Contents };
  /** The book cannot be opened, or a place of it cannot be shown. */
  bookerror: Error;
}

export type EpubViewerEventMap = { [Name in keyof EpubViewerEventDetails]: CustomEvent<EpubViewerEventDetails[Name]> };

/** Attributes and event handlers for JSX. The README tells how to add them to React. */
export type EpubViewerJSX = EpubViewerProperties & { "font-size"?: string } & {
  [Name in keyof EpubViewerEventMap as `on${Name}`]?: (event: EpubViewerEventMap[Name]) => void;
};
