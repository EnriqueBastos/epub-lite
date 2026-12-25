import { naturalSize, type Size } from "./boxes";
import { readViewport } from "./viewport";

/** Values may end in " !important". */
export type Styles = Record<string, string>;

export interface Columns extends Size {
  columnWidth: number;
  gap: number;
}

const BLOCK_PADDING = "20px";
const SCROLLED_PADDING = 1 / 12;

const isLength = (value?: number | null): value is number => value != null && value >= 0;

/** Columns as high as the page. Lines of vertical text are as long as the page is high, so there the columns go down. */
export const columnStyles = ({ width, height, columnWidth, gap }: Columns, isVertical: boolean): Styles => ({
  width: `${width}px`,
  height: `${height}px`,
  "overflow-y": "hidden",
  margin: "0 !important",
  "padding-block": BLOCK_PADDING,
  "padding-inline": `${gap / 2}px !important`,
  "box-sizing": "border-box",
  "max-width": "inherit",
  // The body of the book may have its own number of columns
  columns: `auto ${isVertical ? height - gap : columnWidth}px`,
  "column-fill": "auto",
  "column-gap": `${gap}px`,
  // Glyphs are clipped in old versions of WebKit otherwise: https://github.com/futurepress/epub.js/issues/983
  "-webkit-line-box-contain": "block glyphs replaced",
});

/** One column that grows downwards, or sideways if what is given is the height. */
export const scrolledStyles = (width?: number | null, height?: number | null): Styles => ({
  margin: "0",
  "box-sizing": "border-box",
  ...(isLength(width) && { width: `${width}px`, padding: `0 ${width * SCROLLED_PADDING}px` }),
  ...(isLength(height) && { height: `${height}px` }),
});

export const fixedStyles = ({ width, height }: Size, scale: number): Styles => ({
  width: `${width}px`,
  height: `${height}px`,
  // Background images are not scaled by the transform
  "background-size": `${width * scale}px ${height * scale}px`,
  "background-color": "transparent",
});

/** Size of a fixed page. Those without a viewport are usually a single image. */
export function fixedPageSize(content: Element, fallback: Size): Size {
  const { width, height } = readViewport(content.ownerDocument);
  const picture = naturalSize(content.querySelector("svg[viewBox],img"));
  return {
    width: parseInt(width) || picture?.width || fallback.width,
    height: parseInt(height) || picture?.height || fallback.height,
  };
}
