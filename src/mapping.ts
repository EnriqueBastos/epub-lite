import type { Contents } from "./contents";
import { MEDIA } from "./contents/boxes";
import { EpubCFI } from "./epubcfi";
import { findText, type Position } from "./mapping/pagetext";
import { createMeasure, SLACK, spanOf, type Direction, type Span } from "./mapping/ruler";
import { indexedText } from "./mapping/textindex";

export interface CfiPair {
  start: string;
  end: string;
}

export interface MappingLayout {
  pageWidth?: number;
  [name: string]: any;
}

/** Offsets that are a multiple of the page may come a bit short. */
const ROUNDING = 0.01;

function overlaps(box: Span, page: Span): boolean {
  return box.far > page.near + SLACK && box.near < page.far - SLACK && box.far > box.near;
}

function pictureIn(root: Element, direction: Direction, page: Span): Element | undefined {
  return [...root.querySelectorAll(MEDIA)].find((picture) => overlaps(spanOf(picture.getBoundingClientRect(), direction), page));
}

function cfiOf({ node, offset }: Position, cfiBase: string): string {
  const range = node.ownerDocument!.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  return new EpubCFI(range, cfiBase).toString();
}

function select(contents: Contents, { start, end }: CfiPair): void {
  const from = contents.range(start);
  const to = contents.range(end);
  if (from && to) contents.window.getSelection()?.setBaseAndExtent(from.startContainer, from.startOffset, to.endContainer, to.endOffset);
}

/** Finds the text between two offsets of a chapter by searching, instead of measuring all of it as epub.js does. */
export class Mapping {
  horizontal: boolean;

  constructor(public layout: MappingLayout, public direction = "ltr", axis?: string, private _dev = false) {
    this.horizontal = axis === "horizontal";
  }

  axis(axis?: string): boolean {
    if (axis) this.horizontal = axis === "horizontal";
    return this.horizontal;
  }

  /** CFIs of every page of a view. */
  section({ contents, section }: { contents: Contents; section: { cfiBase: string } }): CfiPair[] {
    const { pageWidth, height } = this.props;
    const length = this.horizontal ? pageWidth : height;
    const total = this.horizontal ? contents.textWidth() : contents.textHeight();
    const pages = length > 0 ? Math.ceil(total / length) : 0;
    const end = this.isBackwards(contents) ? contents.documentElement.clientWidth : undefined;
    return Array.from({ length: pages }, (_, index) => {
      const start = end === undefined ? index * length : end - (index + 1) * length;
      return this.page(contents, section.cfiBase, start, start + length)!;
    });
  }

  /** CFIs of the first and last text between two offsets. */
  page(contents: Contents, cfiBase: string, start: number, end: number): CfiPair | undefined {
    if (!contents?.document?.body) return undefined;
    const pair = this.pairOf(contents, cfiBase, { near: start, far: end });
    if (this._dev) select(contents, pair);
    return pair;
  }

  private pairOf(contents: Contents, cfiBase: string, { near, far }: Span): CfiPair {
    const { body } = contents.document;
    const backwards = this.isBackwards(contents);
    const direction = { horizontal: this.horizontal, backwards };
    const page = this.wholeColumns(backwards ? { near: -far, far: -near } : { near, far });
    const text = findText({ nodes: indexedText(body), page, measure: createMeasure(contents.document, direction) });
    if (text && !text.isEmpty) return { start: cfiOf(text.start, cfiBase), end: cfiOf(text.end, cfiBase) };

    // A page with nothing but a picture is that picture
    const picture = pictureIn(body, direction, page);
    const cfi = picture ? new EpubCFI(picture, cfiBase).toString() : cfiOf(text?.start ?? { node: body, offset: 0 }, cfiBase);
    return { start: cfi, end: cfi };
  }

  private get props(): MappingLayout {
    return this.layout.props ?? this.layout;
  }

  private isBackwards(contents: Contents): boolean {
    return this.horizontal && (this.direction === "rtl" || contents.writingMode() === "vertical-rl");
  }

  /** Text in columns is looked for by whole columns: inside of one, x goes back and forth. */
  private wholeColumns(page: Span): Span {
    const { pageWidth = 0, flow, name } = this.props;
    const hasColumns = this.horizontal && pageWidth > 0 && flow === "paginated" && name !== "pre-paginated";
    if (!hasColumns) return page;
    const columnAt = (x: number) => Math.floor(x / pageWidth + ROUNDING) * pageWidth;
    const near = columnAt(page.near);
    return { near, far: Math.max(columnAt(page.far), near + pageWidth) };
  }
}

export default Mapping;
