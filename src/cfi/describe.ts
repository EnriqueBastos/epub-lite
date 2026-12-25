import { isSameStep, type CfiComponent, type CfiPlace, type CfiStep } from "./component";
import { classInUse, countedNode, isText, joinsText, outermost, positionOf } from "./nodes";

const DOCUMENT = 9;

export interface CfiRange {
  startContainer: Node;
  startOffset: number;
  endContainer: Node;
  endOffset: number;
  collapsed?: boolean;
}

/** Steps from the root of the document to a node, or to an offset in it. */
export function describeNode(node: Node, offset: number | null, ignoreClass?: string): CfiComponent {
  const steps: CfiStep[] = [];
  for (let current = node; current.parentNode && current.parentNode.nodeType !== DOCUMENT; current = current.parentNode) {
    const counted = countedNode(current, ignoreClass);
    if (counted) steps.unshift(stepTo(counted, ignoreClass));
  }
  // Offsets are always of a text
  if (offset != null && steps[steps.length - 1]?.type !== "text") steps.push({ type: "text", index: 0 });
  return { steps, terminal: { offset, assertion: null } };
}

export function describeRange(range: Range | CfiRange, ignoreClass?: string): CfiPlace {
  // Like epub.js, offsets go across split texts only when something is ignored, although positions always do
  const joinedBy = classInUse(range.startContainer.ownerDocument!, ignoreClass);
  const describe = (node: Node, offset: number) => describeNode(node, joinedOffset(node, offset, joinedBy), ignoreClass);

  const start = describe(range.startContainer, range.startOffset);
  if (range.collapsed) return { path: start };
  const end = describe(range.endContainer, range.endOffset);
  const shared = countSharedSteps(start.steps, end.steps);
  const fromShared = (side: CfiComponent) => ({ ...side, steps: side.steps.slice(shared) });
  return {
    range: true,
    path: { steps: start.steps.slice(0, shared), terminal: null },
    start: fromShared(start),
    end: fromShared(end),
  };
}

const stepTo = (node: Node, ignoreClass?: string): CfiStep => ({
  id: (node as Element).id,
  tagName: (node as Element).tagName,
  type: isText(node) ? "text" : "element",
  index: positionOf(node, ignoreClass),
});

/** The last step never goes to the common path, not even when both ends are in the same node. */
function countSharedSteps(start: CfiStep[], end: CfiStep[]): number {
  let shared = 0;
  while (shared < start.length - 1 && isSameStep(start[shared], end[shared])) shared++;
  return shared;
}

/** Offset in the text that joins the node with the ignored elements before it. */
function joinedOffset(node: Node, offset: number, ignoreClass?: string): number {
  if (!ignoreClass || !isText(node)) return offset;
  let joined = offset;
  let previous = outermost(node, ignoreClass).previousSibling;
  while (joinsText(previous, ignoreClass)) {
    joined += previous!.textContent!.length;
    previous = previous!.previousSibling;
  }
  return joined;
}
