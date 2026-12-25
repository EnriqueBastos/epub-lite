import { containsCenter, frames } from "./screen.js";

const CLIP_TOLERANCE = 1.5;
const SMALLEST_SIDE = 0.5;
const CJK = /[\u3040-\u30ff\u4e00-\u9fff]/;

export const withoutBlanks = (text) => text.replace(/\s+/g, "");

export function texts(doc) {
  const isRead = (node) => /\S/.test(node.data) && !node.parentElement.closest("script, style, title");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT, (node) => (isRead(node) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT));
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  return nodes;
}

const isVisible = (rect) => rect.right - rect.left >= SMALLEST_SIDE && rect.bottom - rect.top >= SMALLEST_SIDE;

/** Words, or characters where the script has no spaces between words. */
const wordsOf = (node) => [...node.data.matchAll(CJK.test(node.data) ? /\S/gu : /\S+/g)];

function overflow(clip, rect) {
  const pixels = Math.max(clip.left - rect.left, rect.right - clip.right, clip.top - rect.top, rect.bottom - clip.bottom);
  return pixels > CLIP_TOLERANCE ? Math.round(pixels) : 0;
}

function piecesOfWord({ map, clip }, node, nodeIndex, match) {
  const range = node.ownerDocument.createRange();
  range.setStart(node, match.index);
  range.setEnd(node, match.index + match[0].length);
  return [...range.getClientRects()].filter(isVisible).map(map).map((rect, line) => {
    const visible = containsCenter(clip, rect);
    return { key: `${nodeIndex}:${match.index}:${line}`, text: match[0], node, offset: match.index, rect, visible, clipped: visible ? overflow(clip, rect) : 0 };
  });
}

function touches({ map, clip }, node) {
  const range = node.ownerDocument.createRange();
  range.selectNodeContents(node);
  return [...range.getClientRects()].map(map).some((rect) => rect.right > clip.left && rect.left < clip.right && rect.bottom > clip.top && rect.top < clip.bottom);
}

const piecesOfNode = (chapter, node, index) => wordsOf(node).flatMap((match) => piecesOfWord(chapter, node, index, match));

/** Every word of the chapters on screen, one entry per line it takes. */
export const allPieces = () => frames().flatMap((chapter) => texts(chapter.doc).flatMap((node, index) => piecesOfNode(chapter, node, index)));

/** The words on the current page, one entry per line they take. */
export const pieces = () => frames().flatMap((chapter) => texts(chapter.doc).flatMap((node, index) => (touches(chapter, node) ? piecesOfNode(chapter, node, index) : []))).filter((piece) => piece.visible);

export const pageText = () => pieces().map((piece) => piece.text).join(" ");

/** Place of a point in the text, as the number of non-blank characters before it. */
export function ordinal(doc, node, offset) {
  const range = doc.createRange();
  range.setStart(doc.querySelector("body"), 0);
  range.setEnd(node, offset);
  return withoutBlanks(range.toString()).length;
}

function isSplit({ doc, map, clip }, element) {
  const range = doc.createRange();
  range.selectNodeContents(element);
  const inside = [...range.getClientRects()].filter(isVisible).map((rect) => containsCenter(clip, map(rect)));
  return inside.includes(true) && inside.includes(false);
}

/** Headings with a part on this page and the rest on another. */
export const splitHeadings = () => frames().flatMap((chapter) => [...chapter.doc.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter((heading) => isSplit(chapter, heading)).map((heading) => heading.textContent.trim()));

/** The first `length` characters, after `start`, of the first text in a paragraph of the chapter on screen. */
export function paragraphRange(paragraph, start, length) {
  const [{ doc }] = frames();
  const element = doc.querySelectorAll("p")[paragraph];
  const node = texts(doc).find((text) => element.contains(text));
  const range = doc.createRange();
  range.setStart(node, Math.min(node.length, start));
  range.setEnd(node, Math.min(node.length, start + length));
  return range;
}
