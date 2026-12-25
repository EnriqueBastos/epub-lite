export type Lib = "original" | "ours";

export interface Size { width: number; height: number }

export interface Point {
  index: number;
  href: string;
  cfi: string;
  displayed: { page: number; total: number };
  location?: number;
  percentage?: number;
}

export interface Location {
  start: Point;
  end: Point;
  atStart?: boolean;
  atEnd?: boolean;
  error?: string;
}

/** Places in the text of a chapter, as the number of non-blank characters before them. */
export interface Truth {
  text: boolean;
  first: number;
  firstLength: number;
  firstText: string;
  last: number;
  lastLength: number;
  lastText: string;
  start: number | null;
  end: number | null;
  startsAtBreak?: boolean;
  endsAtBreak?: boolean;
  startsAtPicture?: boolean;
  endsAtPicture?: boolean;
}

export interface Piece { key: string; text: string; clipped: number }

export interface Picture { alt: string; loaded: boolean; natural: [number, number]; size: [number, number]; hidden: number }

/** A page as `walk` found it. The words and pictures are there when it was asked for the content. */
export interface Visit {
  location: Location;
  truth: Truth;
  blank: boolean;
  stuck?: boolean;
  stopped?: boolean;
  pieces: Piece[];
  pictures: Picture[];
  splitHeadings: string[];
  all?: { key: string; text: string }[];
}
