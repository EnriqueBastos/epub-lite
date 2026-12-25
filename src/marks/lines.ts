/** In the coordinates of the viewport of its document. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

const ELEMENTS_AND_TEXT = 5;
const PICTURE = /^(img|svg|video|canvas)$/i;
/** Smaller boxes come from rounding. */
const VISIBLE = 0.5;

/** Lets vertical lines be treated as horizontal ones. */
const swapAxes = ({ left, top, right, bottom }: Box): Box => ({ left: top, top: left, right: bottom, bottom: right });

const copyOf = ({ left, top, right, bottom }: Box): Box => ({ left, top, right, bottom });

const heightOf = (box: Box): number => box.bottom - box.top;

const sharedHeight = (a: Box, b: Box): number => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);

/** Negative if they overlap. */
const gapBetween = (a: Box, b: Box): number => Math.max(a.left, b.left) - Math.min(a.right, b.right);

function isVertical(range: Range): boolean {
  const root = range.commonAncestorContainer;
  const element = (root.nodeType === Node.ELEMENT_NODE ? root : root.parentElement) as Element;
  return element.ownerDocument.defaultView!.getComputedStyle(element).writingMode.startsWith("vertical");
}

function nodesIn(range: Range): Node[] {
  const root = range.commonAncestorContainer;
  const walker = root.ownerDocument!.createTreeWalker(root, ELEMENTS_AND_TEXT);
  const nodes: Node[] = [];
  for (let node: Node | null = root; node; node = walker.nextNode()) if (range.intersectsNode(node)) nodes.push(node);
  return nodes;
}

function rectsOfText(node: Node, range: Range): DOMRect[] {
  const part = node.ownerDocument!.createRange();
  part.selectNodeContents(node);
  if (node === range.startContainer) part.setStart(node, range.startOffset);
  if (node === range.endContainer) part.setEnd(node, range.endOffset);
  return [...part.getClientRects()];
}

function rectsOf(node: Node, range: Range): DOMRect[] {
  if (node.nodeType === Node.TEXT_NODE) return rectsOfText(node, range);
  return PICTURE.test(node.nodeName) ? [(node as Element).getBoundingClientRect()] : [];
}

function grow(line: Box, box: Box): void {
  line.left = Math.min(line.left, box.left);
  line.top = Math.min(line.top, box.top);
  line.right = Math.max(line.right, box.right);
  line.bottom = Math.max(line.bottom, box.bottom);
}

function cutOverlap(box: Box, line: Box): void {
  if (box.top > line.top) box.top = line.bottom;
  else box.bottom = line.top;
}

/** Makes the last line longer, or starts another. */
function addToLines(lines: Box[], box: Box): Box[] {
  const line = lines[lines.length - 1];
  if (!line) return [box];
  const shared = sharedHeight(line, box);
  const gap = gapBetween(line, box);
  const near = Math.min(heightOf(line), heightOf(box)) / 2;
  if (shared > near && gap < near) {
    grow(line, box);
    return lines;
  }
  if (shared > 0 && gap < 0) cutOverlap(box, line);
  lines.push(box);
  return lines;
}

/** The boxes of the text and pictures in a range, one per line and without overlaps: they would show twice as dark. */
export function lineBoxes(range: Range): Box[] {
  const orient = isVertical(range) ? swapAxes : copyOf;
  return nodesIn(range)
    .flatMap((node) => rectsOf(node, range))
    .filter(({ width, height }) => width >= VISIBLE && height >= VISIBLE)
    .map(orient)
    .reduce(addToLines, [])
    .map(orient);
}
