import { nextText, trimmedLength, wordEnd } from "../utils/blanks";
import { decodeUri } from "../utils/url";
import { firstBox, MEDIA } from "./boxes";

const ELEMENTS_AND_TEXT = 5;

const isElement = (node: Node): node is Element => node.nodeType === Node.ELEMENT_NODE;
const isText = (node: Node): node is Text => node.nodeType === Node.TEXT_NODE;
const isShown = (item: Element | Range): boolean => item.getClientRects().length > 0;

/** An empty anchor may be left at the bottom of the page before the one of its heading. */
const isEmpty = (element: Element): boolean =>
  !element.textContent!.trim() && !element.matches(MEDIA) && !element.querySelector(MEDIA);

/** The word at an offset or after it. Blanks at the end belong to the last character. */
function wordAt(text: Text, offset: number): Range {
  const { data } = text;
  const next = nextText(data, offset);
  const start = next < 0 ? Math.max(0, trimmedLength(data) - 1) : next;
  const range = text.ownerDocument.createRange();
  range.setStart(text, start);
  range.setEnd(text, wordEnd(data, start));
  return range;
}

function itemOf(node: Node): Element | Range | undefined {
  if (isText(node)) return node.data.trim() ? wordAt(node, 0) : undefined;
  return isElement(node) && node.matches(MEDIA) ? node : undefined;
}

/** First word or picture that is shown, from a node on. */
function nextShown(node: Node, root: Element): Element | Range | undefined {
  const walker = root.ownerDocument.createTreeWalker(root, ELEMENTS_AND_TEXT);
  walker.currentNode = node;
  for (let next: Node | null = node; next; next = walker.nextNode()) {
    const item = itemOf(next);
    if (item && isShown(item)) return item;
  }
  return undefined;
}

/** What a range starts with: a whole element or a word, if it is shown. */
function itemAtStart({ startContainer, startOffset }: Range): Element | Range | undefined {
  const target = nodeAtStart(startContainer, startOffset);
  if (isText(target)) return wordAt(target, target === startContainer ? startOffset : 0);
  return isElement(target) && !isEmpty(target) ? target : undefined;
}

const nodeAtStart = (container: Node, offset: number): Node => (offset && container.childNodes[offset]) || container;

/** Box of the first thing at or after the start of a range: a whole element, or a word. */
export function boxAt(range: Range, root: Element): DOMRect | undefined {
  const item = itemAtStart(range);
  if (item && isShown(item)) return firstBox(item);
  const node = nodeAtStart(range.startContainer, range.startOffset);
  const next = nextShown(node, root) ?? (isElement(node) ? node : undefined);
  return next && firstBox(next);
}

/** Start of the element that a link with a hash leads to. */
export function rangeOfHash(document: Document, target: string): Range | undefined {
  const [, id] = target.split("#");
  const find = (name: string) => document.getElementById(name) ?? document.getElementsByName(name)[0];
  const element = id ? find(id) ?? find(decodeUri(id)) : undefined;
  if (!element) return undefined;
  const range = document.createRange();
  range.setStart(element, 0);
  return range;
}
