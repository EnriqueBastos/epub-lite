import { MEDIA, type Size } from "./boxes";

/** A picture may lose this part of its size for its figure not to leave a hole at the end of a page. */
const LOSS = 0.2;
const ROUNDING = 1;

/** Space between a figure and what comes before it, were they in the same page. */
const marginBetween = (previous: Element, figure: Element): number =>
  Math.max(parseFloat(getComputedStyle(previous).marginBottom), parseFloat(getComputedStyle(figure).marginTop));

/** What a figure lacks to fit in the page before; undefined if it is not at the start of a page because of that. */
function lackOf(figure: Element, pageEnd: number): number | undefined {
  const previous = figure.previousElementSibling;
  const end = previous && [...previous.getClientRects()].pop()?.bottom;
  const { top, height } = figure.getBoundingClientRect();
  return end && end > top ? end + marginBetween(previous, figure) + height - pageEnd : undefined;
}

function sizeToFit(figure: Element, picture: Element, pageEnd: number): Size | undefined {
  const { width, height } = picture.getBoundingClientRect();
  const lack = (lackOf(figure, pageEnd) ?? Infinity) + ROUNDING;
  return lack > 0 && lack < height * LOSS ? { width, height: height - lack } : undefined;
}

/** Figures that go to the next page for a little room get a smaller picture. Each one moves the ones after it. */
export function fitFigures(content: Element, resize: (picture: HTMLElement, box: Size) => void): void {
  const figures = content.querySelectorAll("figure");
  if (!figures.length) return;
  const pageEnd = content.getBoundingClientRect().bottom - parseFloat(getComputedStyle(content).paddingBottom);
  for (const figure of figures) {
    const pictures = figure.querySelectorAll<HTMLElement>(MEDIA);
    const size = pictures.length === 1 ? sizeToFit(figure, pictures[0], pageEnd) : undefined;
    if (size) resize(pictures[0], size);
  }
}
