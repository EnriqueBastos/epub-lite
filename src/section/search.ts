import { nameOf, textNodes } from "../utils/dom";

export interface TextMatch {
  range: Range;
  excerpt: string;
}

/** A text node and where it is in the text of the whole chapter. */
interface Piece {
  node: Text;
  start: number;
  end: number;
}

const EXCERPT_LENGTH = 150;

/** Every match of a text, whatever its case, spacing and inline markup, that spans at most `maxNodes` text nodes. */
export function findText(root: Node, query: string, maxNodes: number): TextMatch[] {
  if (!query.trim()) return [];
  const nodes = readableTexts(root);
  const text = nodes.map((node) => node.data).join("");
  const pieces = piecesOf(nodes);

  const matches: TextMatch[] = [];
  let first = 0;
  for (const { index: from, 0: found } of text.matchAll(patternFor(query))) {
    const to = from + found.length;
    first = pieceAt(pieces, from, first);
    const last = pieceAt(pieces, to - 1, first);
    if (last - first >= maxNodes) continue;
    const [start, end] = [pieces[first], pieces[last]];
    const range = start.node.ownerDocument.createRange();
    range.setStart(start.node, from - start.start);
    range.setEnd(end.node, to - end.start);
    matches.push({ range, excerpt: excerptAround(text.slice(start.start, end.end), from - start.start) });
  }
  return matches;
}

const readableTexts = (root: Node): Text[] =>
  textNodes(root).filter((node) => !/^(script|style)$/.test(nameOf(node.parentNode!)));

function piecesOf(nodes: Text[]): Piece[] {
  let end = 0;
  return nodes.map((node) => ({ node, start: end, end: (end += node.length) }));
}

/** Index of the piece that has the character at `position`, looked for from `index` on. */
function pieceAt(pieces: Piece[], position: number, index: number): number {
  let found = index;
  while (pieces[found].end <= position) found++;
  return found;
}

/** Books have line breaks between words and soft hyphens inside them. */
function patternFor(query: string): RegExp {
  const characters = [...query.replace(/\s+/g, " ")];
  const escaped = characters.map((char) => (char === " " ? "\\s+" : char.replace(/[\\^$.*+?()[\]{}|/]/, "\\$&")));
  return new RegExp(escaped.join("\u00ad*"), "giu");
}

function excerptAround(text: string, position: number): string {
  if (text.length <= EXCERPT_LENGTH) return text;
  return `...${text.substring(position - EXCERPT_LENGTH / 2, position + EXCERPT_LENGTH / 2)}...`;
}
