import { parseText } from "./request";

export const qs = (node: ParentNode, selector: string): Element | null => node.querySelector(selector);

export const qsa = (node: ParentNode, selector: string): Element[] => [...node.querySelectorAll(selector)];

/** Tag name without prefix, in lower case. */
export const nameOf = (node: Node): string => ((node as Element).localName ?? "").toLowerCase();

/** Children of an element, optionally only those with one tag name. */
export const childrenOf = (node: Element, name?: string): Element[] =>
  [...node.children].filter((child) => !name || nameOf(child) === name);

/** First element whose `epub:type` includes `type`. Documents parsed as HTML have no namespace for it. */
export function byType(root: ParentNode, name: string, type: string): Element | undefined {
  return qsa(root, name).find((element) => epubType(element).split(/\s+/).includes(type));
}

export function epubType(element: Element): string {
  return element.getAttributeNS("http://www.idpf.org/2007/ops", "type") || element.getAttribute("epub:type") || "";
}

/** Text of an element on a single line. */
export const labelOf = (element?: Element | null): string => (element?.textContent ?? "").replace(/\s+/g, " ").trim();

/** Text nodes below `root`, in document order. */
export function textNodes(root: Node): Text[] {
  const walker = (root.ownerDocument ?? (root as Document)).createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
}

/** Requests give text when they cannot tell the type from the extension. */
export const toDocument = (response: unknown, type: "xml" | "xhtml"): Document =>
  typeof response === "string" ? parseText(response, type) : (response as Document);
