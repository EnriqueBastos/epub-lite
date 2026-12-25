import { byType, childrenOf, epubType, labelOf, nameOf, qs, qsa } from "./utils/dom";
import type { Path } from "./utils/path";
import type { LandmarkItem, NavItem } from "./types";

/** Turns an address written in the navigation document into one relative to the package document. */
export type HrefResolver = (href: string) => string;

/** Links of a document start in its directory; those of the package start in the one of the package. */
export function resolverBetween(from: Path, packagePath: Path): HrefResolver {
  return (href) => {
    if (!href || /^[a-z][\w+.-]*:/i.test(href)) return href;
    const [file, hash] = href.split(/(#.*)/s);
    return packagePath.relative(file ? from.resolve(file) : from.path) + (hash ?? "");
  };
}

/** Table of contents and landmarks, from an EPUB 3 nav, an EPUB 2 ncx or a JSON manifest. */
export class Navigation {
  toc: NavItem[] = [];
  landmarks: LandmarkItem[] = [];
  /** Number of entries, nested ones included. */
  length = 0;

  private items = new Map<string, NavItem>();

  constructor(xml?: Document | any[] | null, private resolve: HrefResolver = (href) => href) {
    if (xml) this.parse(xml);
  }

  parse(xml: Document | any[]): void {
    if (Array.isArray(xml)) {
      this.toc = this.load(xml);
    } else if (nameOf(xml.documentElement) === "ncx") {
      this.toc = this.ncxItems(qs(xml, "navMap") ?? xml.documentElement);
    } else {
      const nav = byType(xml, "nav", "toc");
      const list = nav && (childrenOf(nav, "ol")[0] ?? qs(nav, "ol"));
      this.toc = list ? this.navItems(list) : [];
      this.landmarks = this.parseLandmarks(xml);
    }
    this.length = 0;
    this.items.clear();
    this.unpack(this.toc);
  }

  /** The entry with that href, or with that id if the target starts with "#". Without target, the whole list. */
  get(): NavItem[];
  get(target: string): NavItem | undefined;
  get(target?: string): NavItem | NavItem[] | undefined {
    return target ? this.items.get(target) : this.toc;
  }

  /** Landmark by type: https://idpf.github.io/epub-vocabs/structure/ */
  landmark(): LandmarkItem[];
  landmark(type: string): LandmarkItem | undefined;
  landmark(type?: string): LandmarkItem | LandmarkItem[] | undefined {
    return type ? this.landmarks.find((item) => item.type === type) : this.landmarks;
  }

  /** Entries of a JSON manifest. */
  load(json: any[]): NavItem[] {
    return json.map((item) =>
      Object.assign(item, { label: item.title, subitems: item.children ? this.load(item.children) : [] }));
  }

  forEach(fn: (item: NavItem, index: number, toc: NavItem[]) => void): void {
    this.toc.forEach(fn);
  }

  private unpack(toc: NavItem[]): void {
    for (const item of toc) {
      this.length++;
      for (const key of [item.href, item.id && "#" + item.id]) {
        if (key && !this.items.has(key)) this.items.set(key, item);
      }
      this.unpack(item.subitems);
    }
  }

  private navItems(list: Element, parent?: string): NavItem[] {
    return childrenOf(list).flatMap((item) => this.navItem(item, parent) ?? []);
  }

  private navItem(item: Element, parent?: string): NavItem | undefined {
    const nested = childrenOf(item, "ol")[0];
    const content = contentOf(item, nested);
    if (!content) return;
    // Some books wrap the link: <li><p><a>
    const link = content.hasAttribute("href") ? content : qs(content, "a[href]");
    const href = this.resolve(link?.getAttribute("href") ?? "");
    const id = item.getAttribute("id") || href;
    return { id, href, label: labelOf(content), subitems: nested ? this.navItems(nested, id) : [], parent };
  }

  private ncxItems(list: Element, parent?: string): NavItem[] {
    return childrenOf(list, "navpoint").map((item) => {
      const href = this.resolve(childrenOf(item, "content")[0]?.getAttribute("src") ?? "");
      const id = item.getAttribute("id") || href;
      return { id, href, label: labelOf(childrenOf(item, "navlabel")[0]), subitems: this.ncxItems(item, id), parent };
    });
  }

  private parseLandmarks(html: Document): LandmarkItem[] {
    const nav = byType(html, "nav", "landmarks");
    return (nav ? qsa(nav, "li > a") : []).map((link) => ({
      href: this.resolve(link.getAttribute("href") ?? ""),
      label: labelOf(link),
      type: epubType(link) || undefined,
    }));
  }
}

const contentOf = (item: Element, nested?: Element): Element | undefined =>
  childrenOf(item, "a")[0] ?? childrenOf(item, "span")[0] ?? childrenOf(item).find((child) => child !== nested);

export default Navigation;
export type { LandmarkItem, NavItem } from "./types";
