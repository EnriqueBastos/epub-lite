import { BLANK, hasText, indexFrom, nextText, trimmedLength, wordEnd } from "../utils/blanks";
import { SLACK, type Measure, type Span } from "./ruler";
import { firstWhere, type Probe } from "./search";

export interface Position {
  node: Node;
  offset: number;
}

/** The text nodes of a chapter, and the page to look for among them. */
export interface PageQuery {
  nodes: Text[];
  page: Span;
  measure: Measure;
}

export interface PageText {
  start: Position;
  end: Position;
}

type SpanTest = (span: Span) => boolean;

/** Nodes measured before the one the search finds, to see that none of them is on the page too. */
const LOOK_BACK = 12;
/** Thai, Khmer, CJK... Words are not separated by spaces, so a page may start anywhere. */
const UNSPACED = /[\u0e00-\u1fff\u2e80-\uffff]/;

/** The text of a page is found by searching, with few nodes measured. An empty page has the text next to it, `isEmpty`. */
export function findText(query: PageQuery): (PageText & { isEmpty?: boolean }) | undefined {
  const { nodes, page } = query;
  const first = firstPast(query, 0, ({ far }) => far > page.near + SLACK);
  if (!startsInPage(query, first)) return withPosition(nearest(query, first));
  const next = firstPast(query, first, ({ far }) => Math.round(far) > page.far);
  const start = nodes[first];
  const end = nodes[startsInPage(query, next) ? next : previousShown(query, next)];
  return { start: { node: start, offset: startOffset(query, start) }, end: { node: end, offset: endOffset(query, end) } };
}

const withPosition = (position?: Position) => position && { start: position, end: position, isEmpty: true };

/** The end of the text before the page, or else the start of the text after it. */
function nearest(query: PageQuery, next: number): Position | undefined {
  const { nodes } = query;
  const node = nodes[previousShown(query, next)];
  if (node) return { node, offset: trimmedLength(node.data) };
  return nodes[next] && { node: nodes[next], offset: 0 };
}

const startsInPage = ({ nodes, page, measure }: PageQuery, index: number): boolean =>
  index < nodes.length && measure(nodes[index])!.near < page.far - SLACK;

/** First node in document order that passes a test which, once one passes it, all the ones after it do. */
function firstPast({ nodes, measure }: PageQuery, low: number, test: SpanTest): number {
  const probe = (index: number) => {
    const span = measure(nodes[index]);
    return span && test(span);
  };
  const found = firstWhere(low, nodes.length, probe);
  return nodes[found] ? low + earliest(nodes.slice(low, found + 1), (index) => probe(low + index)) : found;
}

/** Cells of a row, floats and the like are not in order: the search may have missed one before the last of these nodes. */
function earliest(nodes: Text[], probe: Probe): number {
  let found = nodes.length - 1;
  const row = nodes[found].parentElement!.closest("tr");
  for (let index = found - 1; index >= 0 && (found - index <= LOOK_BACK || row?.contains(nodes[index])); index--) {
    if (probe(index)) found = index;
  }
  return found;
}

/** Index of the node shown before another, or -1. */
function previousShown({ nodes, measure }: PageQuery, index: number): number {
  while (--index >= 0 && !measure(nodes[index]));
  return index;
}

const isLowSurrogate = (character = ""): boolean => character >= "\udc00" && character <= "\udfff";

/** First character that passes a test, or the length of the text. */
function firstCharacter({ measure }: PageQuery, node: Text, test: SpanTest): number {
  const { data } = node;
  const found = firstWhere(0, data.length, (index) => {
    const span = BLANK.test(data[index]) ? undefined : measure(node, index, index + 1);
    return span && test(span);
  });
  return isLowSurrogate(data[found]) ? found - 1 : found;
}

function startOffset(query: PageQuery, node: Text): number {
  const { data } = node;
  if (query.measure(node)!.near >= query.page.near - SLACK) return 0;
  const start = firstCharacterInPage(query, node);
  if (!hasText(data.slice(0, start))) return 0;
  const startsWord = BLANK.test(data[start - 1]) || UNSPACED.test(data[start]);
  return startsWord ? start : nextWord(query, node, start) ?? start;
}

function firstCharacterInPage(query: PageQuery, node: Text): number {
  const edge = query.page.near;
  const start = firstCharacter(query, node, ({ near }) => near >= edge - SLACK);
  // Only a line cut by the edge may be left
  return start < node.length ? start : firstCharacter(query, node, ({ far }) => far > edge + SLACK) % node.length;
}

/** As in epub.js, a page starts with the first word that begins in it. */
function nextWord({ page, measure }: PageQuery, node: Text, start: number): number | undefined {
  const blank = indexFrom(node.data, BLANK, start);
  const next = blank < 0 ? blank : nextText(node.data, blank);
  const span = next < 0 ? undefined : measure(node, next, next + 1);
  return span && span.near < page.far ? next : undefined;
}

function endOffset(query: PageQuery, node: Text): number {
  const { data } = node;
  const edge = query.page.far;
  const isWhole = Math.round(query.measure(node)!.far) <= edge;
  const next = isWhole ? data.length : firstCharacter(query, node, ({ far }) => far > edge + SLACK);
  return next === data.length ? trimmedLength(data) : breakBefore(query, node, next) ?? endOfWord(data, next);
}

/** Where the text before a character ends, if the page can end there. */
function breakBefore({ page, measure }: PageQuery, node: Text, next: number): number | undefined {
  const end = trimmedLength(node.data.slice(0, next));
  const isHidden = measure(node, next, next + 1)!.near >= page.far - SLACK;
  return isHidden && end && (end < next || UNSPACED.test(node.data[next])) ? end : undefined;
}

/** A word that begins in a page and goes on in the next one belongs to the first. */
function endOfWord(text: string, index: number): number {
  if (!UNSPACED.test(text[index])) return wordEnd(text, index);
  return index + (isLowSurrogate(text[index + 1]) ? 2 : 1);
}
