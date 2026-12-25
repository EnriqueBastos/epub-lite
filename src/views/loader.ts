/** A style sheet decides the whole layout, so it gets longer than the fonts and images that refine it. */
const SHEET_LIMIT = 3000;
const ASSET_LIMIT = 300;

/** Resolves when the document can be used, with a promise in an object for when all that it refers to has arrived. */
export async function loadChapter(iframe: HTMLIFrameElement, parent: HTMLElement, html: string): Promise<{ complete: Promise<void> }> {
  // Scripts could stop the parser half way through what is written
  const isWritable = !iframe.sandbox.contains("allow-scripts");
  const complete = isWritable ? write(iframe, parent, html) : navigate(iframe, parent, html);
  if (!isWritable || !iframe.contentDocument!.body) await complete;
  return { complete };
}

/** Skips a navigation and does not wait for the images. */
function write(iframe: HTMLIFrameElement, parent: HTMLElement, html: string): Promise<void> {
  parent.appendChild(iframe);
  const doc = iframe.contentDocument!;
  doc.open();
  // Not of the iframe: it also loads as an empty page, some browsers do it at once and some later
  const complete = settled(iframe.contentWindow!);
  doc.write(`<!doctype html>${html}`);
  doc.close();
  return complete;
}

function navigate(iframe: HTMLIFrameElement, parent: HTMLElement, html: string): Promise<void> {
  const complete = settled(iframe);
  iframe.srcdoc = html;
  parent.appendChild(iframe);
  return complete;
}

export async function sheetsLoaded(doc: Document, complete: Promise<void>): Promise<void> {
  // One inside of an <svg> is not an HTML element, and has no `relList`
  const pending = [...doc.querySelectorAll("link")].filter(
    (link) => link.relList?.contains("stylesheet") && !link.sheet && !link.disabled,
  );
  if (pending.length) await Promise.race([complete, Promise.all(pending.map(settled)), wait(SHEET_LIMIT)]);
}

export async function assetsLoaded(doc: Document, complete: Promise<void>): Promise<void> {
  // Fonts are only asked for once something has been laid out with them
  void doc.body.offsetHeight;
  await Promise.race([Promise.all([complete, doc.fonts?.ready]), wait(ASSET_LIMIT)]);
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

const settled = (target: EventTarget): Promise<void> =>
  new Promise((resolve) => ["load", "error"].forEach((type) => target.addEventListener(type, () => resolve(), { once: true })));
