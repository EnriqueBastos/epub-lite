const ELEMENT = 1;
const TEXT = 3;

export const isElement = (node: Node): node is Element => node.nodeType === ELEMENT;

export const isText = (node: Node | null): node is Text => node?.nodeType === TEXT;

export const isIgnored = (node: Node | null, ignoreClass?: string | null): boolean =>
  !!ignoreClass && !!(node as Element)?.classList?.contains(ignoreClass);

/** What is ignored makes a single text with the ones around it. */
export const joinsText = (node: Node | null, ignoreClass?: string | null): boolean => isText(node) || isIgnored(node, ignoreClass);

/** The class, only if something in the document has it. */
export const classInUse = (doc: Document, ignoreClass?: string | null): string | undefined =>
  ignoreClass && doc.getElementsByClassName(ignoreClass)[0] ? ignoreClass : undefined;

/** The node that counts for the path instead of `node`; false if it is one to skip. */
export function countedNode(node: Node, ignoreClass?: string): Node | false {
  if (!isText(node)) return !isIgnored(node, ignoreClass) && node;
  const parent = node.parentNode!;
  if (!isIgnored(parent, ignoreClass)) return node;
  return [parent.previousSibling, parent.nextSibling].find(isText) ?? node;
}

/** The node itself, or the ignored element that it is in. */
export const outermost = (node: Node, ignoreClass?: string): Node =>
  isIgnored(node.parentNode, ignoreClass) ? node.parentNode! : node;

/** Position among the siblings of the same type; -1 for what is neither an element nor text. */
export function positionOf(node: Node, ignoreClass?: string): number {
  if (isElement(node)) return elementPosition(node, ignoreClass);
  if (!isText(node)) return -1;
  return ignoreClass ? textRunPosition(node, ignoreClass) : textPosition(node);
}

let knownPositions: Map<Node, number> | undefined;

/** Runs something that makes many CFIs of a document without changing it: positions are counted only once. */
export function countOnce<T>(task: () => T): T {
  knownPositions = new Map();
  try {
    return task();
  } finally {
    knownPositions = undefined;
  }
}

function elementPosition(element: Element, ignoreClass?: string): number {
  const known = ignoreClass ? undefined : knownPositions;
  let position = 0;
  for (let sibling = element.previousElementSibling; sibling; sibling = sibling.previousElementSibling) {
    const siblingPosition = known?.get(sibling);
    if (siblingPosition !== undefined) {
      position += siblingPosition + 1;
      break;
    }
    if (!isIgnored(sibling, ignoreClass)) position++;
  }
  known?.set(element, position);
  return position;
}

function textPosition(text: Text): number {
  let position = 0;
  for (let sibling = text.previousSibling; sibling; sibling = sibling.previousSibling) {
    if (isText(sibling)) position++;
  }
  return position;
}

function textRunPosition(text: Text, ignoreClass: string): number {
  let position = -1;
  for (let node: Node | null = outermost(text, ignoreClass); node; node = node.previousSibling) {
    if (joinsText(node, ignoreClass) && !joinsText(node.previousSibling, ignoreClass)) position++;
  }
  return position;
}
