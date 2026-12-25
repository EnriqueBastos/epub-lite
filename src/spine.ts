import { EpubCFI } from "./epubcfi";
import { Section, type SectionHooks } from "./section";
import { nameOf, qs } from "./utils/dom";
import { Hook } from "./utils/hook";
import { resolvePath } from "./utils/path";
import { decodeUri } from "./utils/url";
import type { PackagingManifestObject, PackagingObject, PackagingSpineItem, SpineItem } from "./types";

/** Turns the href of an item into another way of writing it. */
type Resolver = (path: string, absolute?: boolean) => string;

/** The chapters of a book, in reading order. */
export class Spine {
  spineItems: Section[] = [];
  spineByHref: Record<string, number> = {};
  spineById: Record<string, number> = {};
  hooks: SectionHooks = { serialize: new Hook(), content: new Hook() };
  epubcfi = new EpubCFI();
  loaded = false;
  length = 0;
  items: PackagingSpineItem[] = [];
  manifest: PackagingManifestObject = {};
  spineNodeIndex = 0;

  constructor() {
    this.hooks.content.register(identify);
  }

  unpack(packaging: PackagingObject, resolver: Resolver, canonical: Resolver): void {
    this.items = packaging.spine;
    this.manifest = packaging.manifest;
    this.spineNodeIndex = packaging.spineNodeIndex;
    this.length = this.items.length;
    this.items.forEach((packageItem, index) => {
      const item = this.complete(packageItem, index);
      if (item.href) {
        item.url = resolver(item.href, true);
        item.canonical = canonical(item.href);
      }
      this.append(new Section(item, this.hooks));
    });
    this.loaded = true;
  }

  /**
   * Finds a section by its position, its href (with or without fragment), a CFI or "#" and its idref.
   * Without target, the first one to be read.
   */
  get(target?: string | number | null): Section {
    if (target === undefined) return this.first() ?? this.spineItems[0] ?? null;
    return this.spineItems[this.indexOf(target)!] ?? null;
  }

  each(fn: (section: Section, index: number, sections: Section[]) => void, thisArg?: unknown): void {
    this.spineItems.forEach(fn, thisArg);
  }

  /** First section of the reading order. */
  first(): Section {
    return this.spineItems.find((section) => section.linear)!;
  }

  /** Last section of the reading order. */
  last(): Section {
    return [...this.spineItems].reverse().find((section) => section.linear)!;
  }

  destroy(): void {
    this.each((section) => section.destroy());
    this.hooks.serialize.clear();
    this.hooks.content.clear();
    this.spineItems = [];
    this.spineByHref = {};
    this.spineById = {};
    this.items = [];
    this.manifest = {};
    this.length = 0;
    this.loaded = false;
  }

  private indexOf(target: string | number | null): number | undefined {
    if (typeof target !== "string") return target ?? undefined;
    if (this.epubcfi.isCfiString(target)) return new EpubCFI(target).spinePos;
    if (target.startsWith("#")) return this.spineById[target.slice(1)];
    if (target && !isNaN(Number(target))) return Number(target);
    const href = target.split("#")[0];
    return this.spineByHref[href] ?? this.spineByHref[normalize(href)];
  }

  private complete(item: PackagingSpineItem, index: number): SpineItem {
    const { href = item.href, properties = [] } = this.manifest[item.idref] ?? {};
    item.properties.push(...properties);
    return Object.assign(item, {
      index,
      cfiBase: this.epubcfi.generateChapterComponent(this.spineNodeIndex, index, item.id),
      href,
      // Nothing to show: it stays, as positions of the others depend on it, but reading goes past it
      linear: href ? item.linear : "no",
      next: () => this.neighbour(index, 1),
      prev: () => this.neighbour(index, -1),
    });
  }

  private neighbour(index: number, step: number): Section {
    if (!this.spineItems[index]?.linear) return undefined!;
    let found = index + step;
    while (this.spineItems[found] && !this.spineItems[found].linear) found += step;
    return this.spineItems[found];
  }

  private append(section: Section): void {
    const index = this.spineItems.push(section) - 1;
    this.spineById[section.idref] = index;
    if (!section.href) return;
    for (const key of [section.href, normalize(section.href), section.url]) this.spineByHref[key] = index;
  }
}

/** One spelling for every way of writing a path: "./a%20b.html", "a b.html". */
const normalize = (href: string): string => resolvePath("/", decodeUri(href));

/** Tells the chapter where it is in the book, as its relative addresses must not be seen from the page that shows it. */
function identify(doc: Document, section: Section): void {
  const root = doc.documentElement;
  if (nameOf(root) !== "html") return;
  const head = headOf(root);
  const base = inHead(head, "base");
  base.setAttribute("href", withOrigin(section.url));
  head.prepend(base);
  inHead(head, "link", ["rel", "canonical"]).setAttribute("href", section.canonical);
  inHead(head, "meta", ["name", "dc.identifier"]).setAttribute("content", section.idref);
}

/** A chapter without a head gets it, as the browser does when it shows the chapter: positions depend on it. */
const headOf = (root: Element): Element =>
  qs(root, "head") ?? root.insertBefore(root.ownerDocument.createElementNS(root.namespaceURI, "head"), root.firstChild);

/** The element of the head with that tag and attribute. It is added if there is none. */
function inHead(head: Element, tag: string, attribute?: [name: string, value: string]): Element {
  const found = qs(head, attribute ? `${tag}[${attribute[0]}='${attribute[1]}']` : tag);
  if (found) return found;
  const added = head.appendChild(head.ownerDocument.createElement(tag));
  if (attribute) added.setAttribute(...attribute);
  return added;
}

const withOrigin = (url: string): string =>
  url.includes("://") || location.origin === "null" ? url : location.origin + url;

export default Spine;
