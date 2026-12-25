import type { CfiComponent, CfiStep } from "./component";
import { isElement, isIgnored, isText, joinsText } from "./nodes";

export type Point = [node: Node, offset: number];

export interface Scope {
  doc: Document;
  ignoreClass?: string | null;
}

interface TextPlace {
  parent: Element;
  index: number;
  offset: number;
}

/** The place in the document where a component leads; null if it is not there. */
export function locate({ steps, terminal }: CfiComponent, { doc, ignoreClass }: Scope): Point | null {
  const offset = terminal?.offset ?? 0;
  let parent = doc.documentElement;
  for (const step of steps) {
    if (step.type === "text") return locateText({ parent, index: step.index, offset }, ignoreClass);
    const child = childAt(parent, step, ignoreClass);
    if (!child) return null;
    parent = child;
  }
  return [parent, Math.min(offset, parent.childNodes.length)];
}

function childAt(parent: Element, { index, id }: CfiStep, ignoreClass?: string | null): HTMLElement | undefined {
  const children = ignoreClass ? [...parent.children].filter((child) => !isIgnored(child, ignoreClass)) : parent.children;
  const child = children[index] as HTMLElement | undefined;
  if (!id || child?.id === id) return child;
  // The book has changed: the id is worth more than the position
  return elementById(parent.ownerDocument, id) ?? child;
}

const elementById = (doc: Document, id: string): HTMLElement | null =>
  doc.getElementById(id) ?? doc.getElementById(id.replace(/\^([^])/g, "$1"));

function locateText({ parent, index, offset }: TextPlace, ignoreClass?: string | null): Point | null {
  const nodes = [...parent.childNodes];
  const text = nodes.filter(isText)[index];
  if (!ignoreClass && text && offset <= text.length) return [text, offset];

  // The text may be in pieces, because of what is ignored or because it has been split since
  const first = firstOfRun(nodes, index, ignoreClass);
  const pieces = textsOfRun(first, ignoreClass);
  if (index === 0 && isChildNumber(offset, pieces)) return [parent, Math.min(offset, nodes.length)];
  // With something ignored, epub.js also counts the text before a comment
  const skipped = offset > lengthOf(pieces) ? lengthBefore(first, ignoreClass) : 0;
  return locateInPieces(pieces, offset >= skipped ? offset - skipped : offset);
}

/** epub.js writes the children of an element as if they were characters of its first text. */
const isChildNumber = (offset: number, pieces: Text[]): boolean =>
  pieces.every(isBlank) && (offset > lengthOf(pieces) || !pieces.length);

/** Runs are texts with nothing between them but what is ignored. */
function firstOfRun(siblings: Node[], index: number, ignoreClass?: string | null): Node | undefined {
  const joins = siblings.map((node) => joinsText(node, ignoreClass));
  return siblings.filter((_, i) => joins[i] && !joins[i - 1])[index];
}

function textsOfRun(first: Node | undefined, ignoreClass?: string | null): Text[] {
  const texts: Text[] = [];
  let node: Node | null | undefined = first;
  while (node && joinsText(node, ignoreClass)) {
    texts.push(...textsOf(node));
    node = node.nextSibling;
  }
  return texts;
}

/** Length of what there is between a node and the last element before it. */
function lengthBefore(node: Node | undefined, ignoreClass?: string | null): number {
  let length = 0;
  let previous = node?.previousSibling;
  while (previous && (!isElement(previous) || isIgnored(previous, ignoreClass))) {
    length += previous.textContent!.length;
    previous = previous.previousSibling;
  }
  return length;
}

/** An offset past the end gives the end, so that a CFI still works after small changes in the book. */
function locateInPieces(pieces: Text[], offset: number): Point | null {
  let rest = offset;
  for (const piece of pieces) {
    if (rest <= piece.length) return [piece, rest];
    rest -= piece.length;
  }
  const last = pieces[pieces.length - 1];
  return last ? [last, last.length] : null;
}

const textsOf = (node: Node): Text[] => (isText(node) ? [node] : [...node.childNodes].flatMap(textsOf));

const lengthOf = (texts: Text[]): number => texts.reduce((total, text) => total + text.length, 0);

const isBlank = (text: Text): boolean => !text.data.trim();
