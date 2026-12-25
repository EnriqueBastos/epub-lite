import { childrenOf, nameOf, qs, qsa } from "./utils/dom";
import type {
  NavItem, PackagingManifestItem, PackagingManifestObject, PackagingMetadataObject, PackagingObject, PackagingSpineItem,
} from "./types";

const DC = "http://purl.org/dc/elements/1.1/";

const NCX = "application/x-dtbncx+xml";

const words = (text: string | null): string[] => text?.trim().split(/\s+/).filter(Boolean) ?? [];

/** Reads the package document (OPF) of EPUB 2 and 3, or a JSON manifest. */
export class Packaging implements PackagingObject {
  manifest: PackagingManifestObject = {};
  navPath = "";
  ncxPath = "";
  coverPath = "";
  spineNodeIndex = 0;
  spine: PackagingSpineItem[] = [];
  metadata = {} as PackagingMetadataObject;
  uniqueIdentifier = "";
  /** Only in JSON manifests. */
  toc?: NavItem[];

  constructor(packageDocument?: Document) {
    if (packageDocument) this.parse(packageDocument);
  }

  parse(packageDocument: Document): PackagingObject {
    const metadata = requirePart(packageDocument, "metadata");
    const manifest = requirePart(packageDocument, "manifest");
    const spine = requirePart(packageDocument, "spine");

    this.manifest = parseManifest(manifest);
    this.navPath = this.findPath((item) => item.properties.includes("nav"));
    this.ncxPath = this.findPath((item) => item.type === NCX) || this.pathOf(spine.getAttribute("toc"));
    this.coverPath = this.findPath((item) => item.properties.includes("cover-image")) || this.findNamedCover(metadata);

    this.spineNodeIndex = childrenOf(spine.parentElement!).indexOf(spine);
    this.spine = parseSpine(spine);
    this.uniqueIdentifier = findUniqueIdentifier(packageDocument);
    this.metadata = { ...parseMetadata(metadata), direction: spine.getAttribute("page-progression-direction") };
    return this;
  }

  /** Reads a JSON manifest. */
  load(json: any): PackagingObject {
    this.metadata = json.metadata ?? {};
    this.spine = (json.readingOrder ?? json.spine).map((item: any, index: number) =>
      Object.assign(item, { index, linear: item.linear || "yes", properties: item.properties ?? [] }));
    (json.resources ?? []).forEach((item: any, index: number) => {
      this.manifest[index] = item;
      if ([item.rel].flat().includes("cover")) this.coverPath = item.href;
    });
    this.spineNodeIndex = 0;
    this.toc = json.toc ?? [];
    return this;
  }

  destroy(): void {}

  private findPath(matches: (item: PackagingManifestItem) => boolean): string {
    return Object.values(this.manifest).find(matches)?.href ?? "";
  }

  private pathOf(id: string | null | undefined): string {
    return this.manifest[id!]?.href ?? "";
  }

  /** The cover of EPUB 2. Some books put the path of the image where the id should be. */
  private findNamedCover(metadata: Element): string {
    const cover = qs(metadata, "meta[name='cover']")?.getAttribute("content");
    return this.pathOf(cover) || this.findPath((item) => item.href === cover);
  }
}

function requirePart(packageDocument: Document, name: string): Element {
  const part = qs(packageDocument, name);
  if (!part) throw new Error(`No ${name[0].toUpperCase()}${name.slice(1)} Found`);
  return part;
}

function parseMetadata(xml: Element): Omit<PackagingMetadataObject, "direction"> {
  const all = (tag: string) => [...xml.getElementsByTagNameNS(DC, tag)].map((node) => node.textContent ?? "");
  const first = (tag: string) => (all(tag)[0] ?? "").trim();
  const creators = all("creator").map((name) => name.trim());
  return {
    title: first("title"),
    creator: creators[0] ?? "",
    creators,
    description: first("description"),
    pubdate: first("date"),
    publisher: first("publisher"),
    // As written: book.key() is made with it, and readers have data saved under that key
    identifier: all("identifier")[0] ?? "",
    language: first("language"),
    rights: first("rights"),
    ...parseProperties(xml),
  };
}

function parseProperties(xml: Element) {
  const property = (name: string) => (qs(xml, `meta[property~='${name}']`)?.textContent ?? "").trim();
  return {
    modified_date: property("dcterms:modified"),
    layout: property("rendition:layout"),
    orientation: property("rendition:orientation"),
    flow: property("rendition:flow"),
    viewport: property("rendition:viewport"),
    media_active_class: property("media:active-class"),
    spread: property("rendition:spread"),
  };
}

function parseManifest(xml: Element): PackagingManifestObject {
  const manifest: PackagingManifestObject = {};
  for (const item of qsa(xml, "item")) {
    const read = (name: string) => item.getAttribute(name) ?? "";
    manifest[read("id")] = {
      href: read("href"),
      type: read("media-type"),
      overlay: read("media-overlay"),
      properties: words(read("properties")),
    };
  }
  return manifest;
}

function parseSpine(xml: Element): PackagingSpineItem[] {
  return qsa(xml, "itemref").map((item, index) => ({
    id: item.getAttribute("id"),
    idref: item.getAttribute("idref") ?? "",
    linear: item.getAttribute("linear") || "yes",
    properties: words(item.getAttribute("properties")),
    index,
  }));
}

function findUniqueIdentifier(packageDocument: Document): string {
  const id = packageDocument.documentElement.getAttribute("unique-identifier");
  const node = id && packageDocument.getElementById(id);
  return node && nameOf(node) === "identifier" ? (node.textContent ?? "").trim() : "";
}

export default Packaging;
export type { PackagingManifestItem, PackagingManifestObject, PackagingMetadataObject, PackagingObject, PackagingSpineItem } from "./types";
