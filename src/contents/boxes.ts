/** What is shown whole and never cut in lines. */
export const MEDIA = "img,svg,video,canvas,object,embed,iframe";

export interface Size {
  width: number;
  height: number;
}

/** First box of something: the one that says on which page it starts. */
export const firstBox = (item: Element | Range): DOMRect =>
  [...item.getClientRects()].find((rect) => rect.width || rect.height) ?? item.getBoundingClientRect();

/** From the first box of the content to the last one, in the coordinates of the viewport. */
export function textBox(content: Element): DOMRect {
  const range = content.ownerDocument.createRange();
  range.selectNodeContents(content);
  return range.getBoundingClientRect();
}

const startsAtRight = ({ direction, writingMode }: CSSStyleDeclaration): boolean =>
  direction === "rtl" || writingMode === "vertical-rl";

/** Space the content takes up to its last column, with the padding and borders of the body. */
export function widthOf(content: Element, style: CSSStyleDeclaration): number {
  const text = textBox(content);
  const body = content.getBoundingClientRect();
  const sum = (...names: string[]) => names.reduce((total, name) => total + parseFloat(style.getPropertyValue(name)), 0);
  const margins = sum("margin-left", "margin-right");
  if (!text.width) return margins + sum("padding-left", "padding-right");
  // From the edge where the text starts, not from the leftmost text: otherwise a narrow first page counts less
  return startsAtRight(style)
    ? margins + body.right - text.left + sum("padding-left", "border-left-width")
    : margins + text.right - body.left + sum("padding-right", "border-right-width");
}

/** Size of a picture by itself; undefined until it has loaded. */
export function naturalSize(picture: any): Size | undefined {
  const { naturalWidth, naturalHeight, videoWidth, videoHeight, viewBox } = picture ?? {};
  const width = naturalWidth || videoWidth || viewBox?.baseVal?.width;
  const height = naturalHeight || videoHeight || viewBox?.baseVal?.height;
  return width && height ? { width, height } : undefined;
}
