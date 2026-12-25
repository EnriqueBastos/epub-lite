import { session } from "./session.js";
import { ordinal, texts, withoutBlanks } from "./text.js";

const EXCERPT = 20;
const { ELEMENT_NODE, TEXT_NODE } = Node;

function startPath(cfi) {
  const path = cfi.replace(/^epubcfi\(|\)$/g, "").split("!").pop();
  const [parent, start] = path.split(",");
  return parent + (start ?? "");
}

/**
 * epub.js numbers a text by its place among the text nodes of its parent (1, 3, 5...), not by the elements before it as
 * the specification says. Stored CFIs depend on that, so it is what counts here.
 */
function step(node, number, id) {
  if (number % 2) return [...node.childNodes].filter((child) => child.nodeType === TEXT_NODE)[(number - 1) / 2];
  return (id && node.ownerDocument.getElementById(id.replace(/\^(.)/g, "$1"))) || node.children[number / 2 - 1];
}

/** Finds the point of a CFI without the library. */
export function readCfi(cfi, doc) {
  const [steps, offset = 0] = startPath(cfi).split(":");
  let node = doc.documentElement;
  for (const [, number, id] of steps.matchAll(/\/(\d+)(?:\[([^\]]*)\])?/g)) {
    node = step(node, Number(number), id);
    if (!node) return null;
  }
  return { node, offset: node.nodeType === TEXT_NODE ? Math.min(Number(offset), node.length) : 0 };
}

function stepTo(node) {
  let number = node.nodeType === ELEMENT_NODE ? 2 : 1;
  for (let before = node.previousSibling; before; before = before.previousSibling) if (before.nodeType === node.nodeType) number += 2;
  return `/${number}${node.id ? `[${node.id}]` : ""}`;
}

function pathTo(node) {
  let path = "";
  for (let current = node; current.parentElement; current = current.parentElement) path = stepTo(current) + path;
  return path;
}

function wordStartAt(nodes, fraction) {
  let left = Math.floor(nodes.reduce((sum, node) => sum + node.length, 0) * fraction);
  for (const node of nodes) {
    if (left < node.length) return { node, offset: node.data.lastIndexOf(" ", left) + 1 };
    left -= node.length;
  }
  return { node: nodes[nodes.length - 1], offset: 0 };
}

/** A CFI for the word at `fraction` of a chapter, made here so that both libraries are sent to the same place. */
export async function cfiAt(index, fraction) {
  const section = session.book.spine.get(index);
  const root = await section.load(session.book.load.bind(session.book));
  const { node, offset } = wordStartAt(texts(root.ownerDocument), fraction);
  return `epubcfi(${section.cfiBase}!${pathTo(node)}:${offset})`;
}

const placeAndText = (doc, node, offset) => {
  const place = ordinal(doc, node, offset);
  return `${place} ${withoutBlanks(doc.querySelector("body").textContent).slice(place, place + EXCERPT)}`;
};

/** The text at a CFI and its place, which are the same however the library anchors its range. */
export async function around(cfi) {
  const range = await session.book.getRange(cfi);
  return range && placeAndText(range.startContainer.ownerDocument, range.startContainer, range.startOffset);
}

/** What `around` should give, found without the library. */
export async function aroundUnaided(cfi) {
  const section = session.book.spine.get(cfi);
  const { ownerDocument } = await section.load(session.book.load.bind(session.book));
  const point = readCfi(cfi, ownerDocument);
  return point && placeAndText(ownerDocument, point.node, point.offset);
}
