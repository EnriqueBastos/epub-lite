import type { Contents } from "../contents";
import { MEDIA, type Size } from "../contents/boxes";
import { FIT_STYLES } from "../contents/fit";
import type { Layout } from "../layout";

/** A line is higher than the picture in it: this leaves room for its descenders. */
const PICTURE_HEIGHT = 0.95;
/** A picture under a heading leaves room for it, or the heading would be alone in the page before. */
const UNDER_HEADING = 0.8;
const HEADINGS = "h1,h2,h3,h4,h5,h6";

const maxHeight = (height: number, part = 1): string => (height < Infinity ? `max-height:${Math.floor(height * part)}px;` : "");

/** What the book may decide: it has no specificity and goes before the styles of the book. */
const defaultStyles = (height: number): string => `:where(body){overflow-wrap:break-word}
:where(body *){max-inline-size:100%}
:where(${MEDIA}){max-width:100%;${maxHeight(height)}object-fit:contain;box-sizing:border-box;break-inside:avoid}
:where(:is(${HEADINGS})+*,:is(${HEADINGS})+* *):where(${MEDIA}){${maxHeight(height, UNDER_HEADING)}}
:where(img[width][height],video[width][height]){height:auto}
:where(pre){white-space:pre-wrap;text-align:start}
:where(${HEADINGS},dt,thead,tr:first-child){break-after:avoid;break-inside:avoid}
:where(figure,tr){break-inside:avoid}
:where(figcaption){break-before:avoid}`;

const PAGINATED_STYLES = "html{margin:0!important;padding:0!important}";

/** Room that a page, or a scrolled chapter, has for its content. */
function roomIn(layout: Layout, style: CSSStyleDeclaration): Size {
  const isPaginated = layout.flow() === "paginated";
  const padding = (...names: string[]) => names.reduce((sum, name) => sum + parseFloat(style.getPropertyValue(name)), 0) || 0;
  const isSpread = isPaginated && layout.divisor > 1;
  const width = isSpread ? layout.columnWidth : layout.width - padding("padding-left", "padding-right");
  const height = (layout.height - padding("padding-top", "padding-bottom")) * PICTURE_HEIGHT;
  const isBounded = isPaginated || style.writingMode.startsWith("vertical");
  return { width: Math.floor(width), height: isBounded ? Math.floor(height) : Infinity };
}

/** Keeps a chapter inside its columns. What does not fit in spite of the default styles is fitted one by one. */
export function applyBaseStyles(contents: Contents, layout: Layout): void {
  const style = contents.window.getComputedStyle(contents.content);
  const room = roomIn(layout, style);
  const isVertical = style.writingMode.startsWith("vertical");
  const required = (layout.flow() === "paginated" ? PAGINATED_STYLES : "") + FIT_STYLES;
  contents.setBaseStyles(defaultStyles(room.height), required, isVertical ? undefined : room);
}
