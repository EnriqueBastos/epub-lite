import { Url } from "../utils/url";

/** How long a selection has to rest to be told. */
const SELECTION_REST = 250;
const XLINK = "http://www.w3.org/1999/xlink";
const PROTOCOL = /^[a-z][a-z\d+.-]*:/i;
/** What the browser would show in the place of the chapter: "https:/site.com" is an address too. */
const OTHER_PAGE = /:\/\/|^(https?|data|blob|about):/i;
/** Observing more blocks than this costs more than it is worth. */
const MOST_BLOCKS = 100;

/** Calls back with what is selected, once it stops changing. */
export function onSelected(document: Document, callback: (range: Range) => void, signal: AbortSignal): void {
  let timeout: ReturnType<typeof setTimeout>;
  const tell = () => {
    const selection = document.getSelection();
    if (selection?.rangeCount && !selection.isCollapsed) callback(selection.getRangeAt(0));
  };
  const wait = () => {
    clearTimeout(timeout);
    timeout = setTimeout(tell, SELECTION_REST);
  };
  document.addEventListener("selectionchange", wait, { passive: true, signal });
  signal.addEventListener("abort", () => clearTimeout(timeout));
}

/** Calls back with the element that has loaded, or without it for fonts. Load events do not bubble. */
export function onLoaded(document: Document, callback: (element?: Element) => void, signal: AbortSignal): void {
  const tell = (event: Event) => callback(event.target as Element);
  document.addEventListener("load", tell, { capture: true, signal });
  document.addEventListener("loadedmetadata", tell, { capture: true, signal });
  document.fonts?.addEventListener("loadingdone", () => callback(), { signal });
}

/** Content in columns grows sideways without any change in the size of the body, but its children do change. */
export function onResized(content: Element, callback: () => void, signal: AbortSignal): void {
  const observer = new ResizeObserver(callback);
  const blocks = [...content.children];
  observer.observe(content.ownerDocument.documentElement);
  if (blocks.length < MOST_BLOCKS) blocks.forEach((block) => observer.observe(block));
  signal.addEventListener("abort", () => observer.disconnect());
}

/** Calls back with the path of the links to the book. Those to other sites are left to the browser, in another window. */
export function onLink(content: Element, callback: (href: string) => void, signal: AbortSignal): void {
  const follow = (event: Event) => {
    const link = (event.target as Element).closest("a,area");
    const href = (link?.getAttribute("href") ?? link?.getAttributeNS(XLINK, "href"))?.trim();
    if (!href || event.defaultPrevented) return;
    if (PROTOCOL.test(href)) return openOutside(link!, href);
    event.preventDefault();
    callback(resolveLink(content.ownerDocument, href));
  };
  content.addEventListener("click", follow, { signal });
}

/** Not for "mailto:" and the like, which open no page. */
function openOutside(link: Element, href: string): void {
  if (OTHER_PAGE.test(href)) link.setAttribute("target", "_blank");
}

function resolveLink(document: Document, href: string): string {
  const base = document.querySelector("base")?.getAttribute("href") ?? undefined;
  const url = new Url(href, base);
  return url.Path.path + url.hash;
}
