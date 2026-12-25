type Declarations = Record<string, string | number>;
/** `{ selector: { property: value } }`, or `[[selector, [property, value, important?], ...], ...]` as in insertRule's docs. */
export type StyleRules = Record<string, Declarations | Declarations[]> | any[][];

const rule = (selector: string, declarations: string[]): string => `${selector}{${declarations.join(";")}}`;

function rulesOfList(rules: any[][]): string[] {
  return rules.map(([selector, ...rest]) => {
    const declarations: any[][] = Array.isArray(rest[0]?.[0]) ? rest[0] : rest;
    return rule(selector, declarations.map(([name, value, important]) => `${name}:${value}${important ? " !important" : ""}`));
  });
}

function rulesOfObject(rules: Record<string, Declarations | Declarations[]>): string[] {
  return Object.entries(rules).flatMap(([selector, blocks]) =>
    [blocks].flat().map((block) => rule(selector, Object.entries(block).map(([name, value]) => `${name}:${value}`))));
}

export const toCss = (rules: StyleRules): string => (Array.isArray(rules) ? rulesOfList(rules) : rulesOfObject(rules)).join("\n");

/** The <style> with an id, which is created at the end of the head, or at its start for `prepend`. */
export function styleElement(document: Document, id: string, place: "append" | "prepend" = "append"): HTMLElement {
  const existing = document.getElementById(id);
  if (existing) return existing;
  const style = document.createElement("style");
  style.id = id;
  document.head[place](style);
  return style;
}

/** Resolves with false if it cannot be loaded. */
export function loadInHead(element: HTMLElement): Promise<boolean> {
  return new Promise((resolve) => {
    element.onload = () => resolve(true);
    element.onerror = () => resolve(false);
    element.ownerDocument.head.append(element);
  });
}

/** Adds a stylesheet, unless it is there already. The one with the same id is removed once the new one has loaded. */
export async function addLink(document: Document, src: string, id = ""): Promise<boolean> {
  const links = [...document.querySelectorAll<HTMLLinkElement>("link[rel='stylesheet']")];
  if (links.some((link) => link.getAttribute("href") === src)) return true;
  const link = document.createElement("link");
  Object.assign(link, { id, rel: "stylesheet", type: "text/css", href: src });
  const loaded = await loadInHead(link);
  // Only now, so that there is no moment without styles
  links.filter((previous) => id && previous.id === id).forEach((previous) => previous.remove());
  return loaded;
}

/** Tells whoever waits for a stylesheet that is still loading, which would wait for ever otherwise. */
export function removeInserted(element: Element | null): void {
  element?.dispatchEvent(new Event("error"));
  element?.remove();
}
