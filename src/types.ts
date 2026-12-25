import type { Section } from "./section";

export type RequestMethod = (
  url: string,
  type?: string | null,
  withCredentials?: any,
  headers?: any,
) => Promise<any>;

/** What a section needs to load itself; `book.load.bind(book)` is one. */
export type SectionRequest = (url: string) => Promise<any>;

export type BookInput = string | ArrayBuffer | ArrayBufferView | Blob;

export interface BookOptions {
  /** Used instead of the default request. */
  requestMethod?: RequestMethod;
  requestCredentials?: any;
  requestHeaders?: any;
  /** "binary" or "base64", for archived books. */
  encoding?: string;
  /** How the assets of archived books are given to the page: "blobUrl", "base64" or "none". */
  replacements?: string;
  /** Canonical url of a path. */
  canonical?: (path: string) => string;
  /** Skips guessing the type of the input: "binary", "base64", "epub", "opf", "json" or "directory". */
  openAs?: string;
  /** Name of the storage where the book is kept to be read offline. */
  store?: string;
}

export interface PackagingMetadataObject {
  title: string;
  /** The first creator; all of them are in `creators`. */
  creator: string;
  creators: string[];
  description: string;
  pubdate: string;
  publisher: string;
  identifier: string;
  language: string;
  rights: string;
  modified_date: string;
  layout: string;
  orientation: string;
  flow: string;
  viewport: string;
  media_active_class: string;
  spread: string;
  /** The `page-progression-direction` of the spine: "ltr", "rtl", "default" or null. */
  direction: string | null;
}

export interface PackagingManifestItem {
  href: string;
  type: string;
  overlay?: string;
  properties: string[];
}

export interface PackagingManifestObject {
  [id: string]: PackagingManifestItem;
}

export interface PackagingSpineItem {
  id?: string | null;
  idref: string;
  linear?: string;
  properties: string[];
  index: number;
  href?: string;
}

export interface PackagingObject {
  metadata: PackagingMetadataObject;
  spine: PackagingSpineItem[];
  manifest: PackagingManifestObject;
  navPath: string;
  ncxPath: string;
  coverPath: string;
  spineNodeIndex: number;
  toc?: NavItem[];
}

export interface SpineItem extends PackagingSpineItem {
  cfiBase: string;
  url?: string;
  canonical?: string;
  next: () => Section;
  prev: () => Section;
}

export interface NavItem {
  id: string;
  href: string;
  label: string;
  subitems: NavItem[];
  /** Id of the item that contains this one. */
  parent?: string;
}

export interface LandmarkItem {
  href: string;
  label: string;
  type?: string;
}

export interface PageListItem {
  href: string;
  page: number;
  cfi?: string;
  packageUrl?: string;
}

export interface LayoutSettings {
  layout?: string;
  spread?: string;
  orientation?: string;
  [property: string]: string | undefined;
}

export interface SearchResult {
  cfi: string;
  excerpt: string;
}
