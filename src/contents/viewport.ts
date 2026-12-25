export interface ViewportSettings {
  width?: string | number;
  height?: string | number;
  scale?: string | number;
  minimum?: string | number;
  maximum?: string | number;
  scalable?: string;
}

export type Viewport = Record<keyof ViewportSettings, any>;

const NAMES: Record<keyof ViewportSettings, string> = {
  width: "width",
  height: "height",
  scale: "initial-scale",
  minimum: "minimum-scale",
  maximum: "maximum-scale",
  scalable: "user-scalable",
};
const KEYS = Object.keys(NAMES) as (keyof ViewportSettings)[];
/** Also a name without a value, for none of its characters to be looked at twice. */
const SETTING = /([\w-]+)(?:\s*=\s*([^,;\s]*))?/g;

const findMeta = (document: Document): Element | null => document.querySelector("meta[name='viewport']");

function addMeta(document: Document): Element {
  const meta = document.createElement("meta");
  meta.setAttribute("name", "viewport");
  document.head.append(meta);
  return meta;
}

function serialize(settings: Viewport): string {
  const { scale, scalable } = settings;
  const written = scalable === "no" ? { ...settings, minimum: scale, maximum: scale } : settings;
  return KEYS.filter((key) => written[key]).map((key) => `${NAMES[key]}=${written[key]}`).join(", ");
}

export function readViewport(document: Document): Viewport {
  const content = findMeta(document)?.getAttribute("content") ?? "";
  const written = new Map([...content.matchAll(SETTING)].map(([, name, value]) => [name, value]));
  return Object.fromEntries(KEYS.map((key) => [key, written.get(NAMES[key])])) as Viewport;
}

/** What is not in the settings stays as it was. */
export function writeViewport(document: Document, settings: ViewportSettings): Viewport {
  const all = { ...readViewport(document), ...settings };
  const meta = findMeta(document) ?? addMeta(document);
  const content = serialize(all);
  if (meta.getAttribute("content") !== content) meta.setAttribute("content", content);
  return all;
}
