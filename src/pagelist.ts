import { EpubCFI } from "./epubcfi";
import { firstWhere } from "./mapping/search";
import { byType, labelOf, nameOf, qs, qsa } from "./utils/dom";
import type { HrefResolver } from "./navigation";
import type { PageListItem } from "./types";

/** Pages of the printed edition, from an EPUB 3 nav or an EPUB 2 ncx. */
export class PageList {
  pageList: PageListItem[] = [];
  pages: number[] = [];
  /** CFIs of the pages, for the lists that give them. */
  locations: string[] = [];
  epubcfi = new EpubCFI();
  firstPage = 0;
  lastPage = 0;
  totalPages = 0;

  constructor(xml?: Document | null, private resolve: HrefResolver = (href) => href) {
    if (xml) this.process((this.pageList = this.parse(xml)));
  }

  parse(xml: Document): PageListItem[] {
    if (nameOf(xml.documentElement) === "ncx") {
      return qsa(xml, "pageList pageTarget").map((item) =>
        this.item(qs(item, "content")?.getAttribute("src"), qs(item, "navLabel")));
    }
    const nav = byType(xml, "nav", "page-list");
    return (nav ? qsa(nav, "li a") : []).map((link) => this.item(link.getAttribute("href"), link));
  }

  /** Page of a CFI; -1 if the list has no CFIs. */
  pageFromCfi(cfi: string): number {
    const { length } = this.locations;
    if (!length) return -1;
    const target = new EpubCFI(cfi);
    const next = firstWhere(0, length, (index) => this.epubcfi.compare(this.locations[index], target) > 0);
    return this.pages[Math.max(0, next - 1)];
  }

  /** CFI of a page; -1 if it is not known. */
  cfiFromPage(page: string | number): string | -1 {
    return this.locations[this.pages.indexOf(typeof page === "number" ? page : parseInt(page))] ?? -1;
  }

  pageFromPercentage(percent: number): number {
    return Math.round(this.totalPages * percent);
  }

  percentageFromPage(page: number): number {
    return Math.round(((page - this.firstPage) / this.totalPages) * 1000) / 1000;
  }

  percentageFromCfi(cfi: string): number {
    return this.percentageFromPage(this.pageFromCfi(cfi));
  }

  destroy(): void {}

  private item(href: string | null | undefined, label: Element | null): PageListItem {
    const item: PageListItem = { href: href ?? "", page: parseInt(labelOf(label)) };
    if (item.href.includes("epubcfi")) {
      // Its address is one of the package document and a CFI, not one of a chapter
      const [packageUrl, cfi] = item.href.split("#");
      return { ...item, cfi, packageUrl };
    }
    return { ...item, href: this.resolve(item.href) };
  }

  private process(pageList: PageListItem[]): void {
    this.pages = pageList.map((item) => item.page);
    this.locations = pageList.flatMap((item) => item.cfi ?? []);
    // The first pages are often in roman numerals
    const numbers = this.pages.filter((page) => !isNaN(page));
    this.firstPage = numbers[0] ?? 0;
    this.lastPage = numbers[numbers.length - 1] ?? 0;
    this.totalPages = this.lastPage - this.firstPage;
  }
}

export default PageList;
export type { PageListItem } from "./types";
