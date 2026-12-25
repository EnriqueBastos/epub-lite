export function addToHead(doc: Document, name: string, attributes: Record<string, string>): Element {
  const element = doc.createElement(name);
  for (const key in attributes) element.setAttribute(key, attributes[key]);
  doc.getElementsByTagName("head")[0]?.appendChild(element);
  return element;
}
