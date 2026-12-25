import { Archive } from "./archive";
import { deferParts, type BookParts, type LoadedParts, type LoadingParts } from "./book/parts";
import { Container } from "./container";
import { DisplayOptions } from "./displayoptions";
import { EpubCFI } from "./epubcfi";
import { Locations } from "./locations";
import { Navigation, resolverBetween, type HrefResolver } from "./navigation";
import { Packaging } from "./packaging";
import { PageList } from "./pagelist";
import { Rendition, type RenditionOptions } from "./rendition";
import { Resources } from "./resources";
import type { Section } from "./section";
import { Spine } from "./spine";
import { Store } from "./store";
import { EVENTS } from "./utils/constants";
import { defer, type Deferred } from "./utils/core";
import { toDocument } from "./utils/dom";
import { Emitter } from "./utils/emitter";
import { Path } from "./utils/path";
import { request } from "./utils/request";
import { Url } from "./utils/url";
import type { BookInput, BookOptions, RequestMethod } from "./types";

const CONTAINER_PATH = "META-INF/container.xml";
const IBOOKS_DISPLAY_OPTIONS_PATH = "META-INF/com.apple.ibooks.display-options.xml";

const ARCHIVED = ["binary", "base64", "epub"];

/** An EPUB: opens it and gives access to what it has. */
export class Book extends Emitter {
  settings: BookOptions;
  /** Resolves when the book can be displayed; rejects if it cannot be opened. It stays pending if it is destroyed before. */
  opened!: Promise<Book>;
  opening!: Deferred<Book>;
  loading!: LoadingParts;
  /** One promise for each part of the book. They reject if it cannot be opened. */
  loaded!: LoadedParts;
  /** Resolves when all of `loaded` has. */
  ready!: Promise<unknown[]>;
  isOpen = false;
  isRendered = false;
  archived = false;

  request: RequestMethod;
  spine = new Spine();
  locations: Locations;
  navigation!: Navigation;
  pageList!: PageList;
  url!: Url;
  path!: Path;
  archive!: Archive;
  storage!: Store;
  resources!: Resources;
  rendition!: Rendition;
  container!: Container;
  packaging!: Packaging;
  /** Same as `packaging`. */
  package!: Packaging;
  displayOptions?: DisplayOptions;
  /** Path of the cover image. */
  cover?: string;

  private address?: BookInput;
  private failed = false;
  private destroyed = false;

  /**
   * @param url address of the book, or its bytes. It can be left out to call `open` later
   * @example new Book("/path/to/book.epub", { openAs: "epub" })
   */
  constructor(url?: BookInput | BookOptions, options?: BookOptions) {
    super();
    const input = isInput(url) ? url : undefined;
    this.settings = { ...(options ?? (input === undefined ? (url as BookOptions) : undefined)) };
    this.request = this.settings.requestMethod ?? request;
    this.locations = new Locations(this.spine, this.load.bind(this));
    this.reset();
    if (this.settings.store) this.store(this.settings.store);

    if (input) {
      this.open(input, this.settings.openAs).catch((cause) => {
        this.emit(EVENTS.BOOK.OPEN_FAILED, new Error(`Cannot load book at ${input}`, { cause }));
      });
    }
  }

  /**
   * Opens a book.
   * @param what forces the type of the input: "binary", "base64", "epub", "opf", "json" or "directory"
   */
  async open(input: BookInput, what?: string): Promise<Book> {
    if (this.failed) this.reset();
    try {
      await this.start(input, what || this.determineType(input));
    } catch (error) {
      this.failed = true;
      for (const part of [this.opening, ...Object.values(this.loading)]) part.reject(error);
      throw error;
    }
    return this.opened;
  }

  /** Reads a file of the book: a document, or whatever its extension means. */
  load(path: string): Promise<any> {
    const url = this.resolve(path);
    return this.whileAlive(this.archived ? this.archive!.request(url) : this.fetch(url));
  }

  /**
   * Path of a file from the root of the book.
   * @param absolute false to leave out the origin
   */
  resolve(path: string, absolute?: boolean): string {
    if (!path || path.includes("://")) return path;
    const resolved = this.path ? this.path.resolve(path) : path;
    return absolute !== false && this.url ? this.url.resolve(resolved) : resolved;
  }

  canonical(path: string): string {
    if (!path) return "";
    return this.settings.canonical ? this.settings.canonical(path) : this.resolve(path, true);
  }

  determineType(input: BookInput): string {
    if (this.settings.encoding === "base64") return "base64";
    if (typeof input !== "string") return "binary";
    if (input.startsWith("blob:")) return "epub";
    const extension = /\.(\w+)$/.exec(input.replace(/[?#].*$/, ""))?.[1].toLowerCase();
    return extension && ["epub", "opf", "json"].includes(extension) ? extension : "directory";
  }

  /** Same as `book.spine.get`. */
  section(target?: string | number): Section {
    return this.spine.get(target);
  }

  /** Shows the book in an element, given itself or by its id. */
  renderTo(element: Element | string, options?: RenditionOptions): Rendition {
    this.rendition = new Rendition(this, options);
    this.rendition.attachTo(element as HTMLElement);
    return this.rendition;
  }

  setRequestCredentials(credentials: any): void {
    this.settings.requestCredentials = credentials;
  }

  setRequestHeaders(headers: any): void {
    this.settings.requestHeaders = headers;
  }

  /** Keeps the files that are read in a local storage, to use them when there is no connection. */
  store(name: string): Store {
    const fromNetwork = this.settings.requestMethod ?? request;
    const requester: RequestMethod = (url, type, ...rest) =>
      this.archived && url !== this.address ? this.archive!.request(url, type) : fromNetwork(url, type, ...rest);
    this.storage = new Store(name, requester, this.resolve.bind(this));
    this.request = this.storage.request.bind(this.storage);
    return this.storage;
  }

  /** Url of the cover image, or null if there is none. */
  async coverUrl(): Promise<string | null> {
    const cover = await this.loaded.cover;
    if (!cover) return null;
    return this.archived ? this.whileAlive(this.archive!.createUrl(cover)) : cover;
  }

  /** The place of a CFI in the document of its chapter, which is loaded if needed. */
  async getRange(cfiRange: string): Promise<Range | null> {
    const cfi = new EpubCFI(cfiRange);
    const section = this.spine.get(cfi.spinePos);
    if (!section) throw new Error("CFI could not be found");
    const contents = await section.load(this.load.bind(this));
    return cfi.toRange(contents.ownerDocument);
  }

  /** Name to save data of the book under. It is the one that epub.js gives. */
  key(identifier?: string): string {
    return `epubjs:0.3:${identifier || this.packaging?.metadata.identifier || this.url?.filename}`;
  }

  /** Frees everything. It can be called at any moment: what is still loading stops without an error. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    this.isOpen = this.isRendered = false;
    for (const part of [this.rendition, this.locations, this.spine, this.resources, this.archive, this.storage]) part?.destroy();
    this.rendition = undefined!;
  }

  /** Opens a zipped book from its bytes. */
  async openEpub(data: BookInput, encoding = this.settings.encoding): Promise<void> {
    await this.unarchive(data, encoding);
    await this.openPackaging(await this.openContainer(CONTAINER_PATH));
  }

  async unarchive(input: BookInput, encoding?: string): Promise<Archive> {
    this.archive ??= new Archive();
    await this.whileAlive(this.archive.open(input, encoding === "base64"));
    return this.archive;
  }

  /** Path of the package document, which the container gives. */
  async openContainer(url: string): Promise<string> {
    this.container = new Container(toDocument(await this.load(url), "xml"));
    return this.resolve(this.container.packagePath);
  }

  async openPackaging(url: string): Promise<void> {
    this.path = new Path(url);
    this.unpack(new Packaging(toDocument(await this.load(url), "xml")));
  }

  /** Opens a book described by a JSON manifest instead of a package document. */
  async openManifest(url: string): Promise<void> {
    this.path = new Path(url);
    const packaging = new Packaging();
    packaging.load(await this.load(url));
    this.unpack(packaging);
  }

  unpack(packaging: Packaging): void {
    const { manifest, metadata, coverPath } = packaging;
    this.packaging = this.package = packaging;
    this.spine.unpack(packaging, this.resolve.bind(this), this.canonical.bind(this));
    this.resources = this.createResources(packaging);
    // Assets are only read by the chapters that use them, when they are shown
    this.spine.hooks.replace = async (output, sectionUrl) =>
      this.replacesAssets() ? this.resources!.substitute(output, sectionUrl) : output;
    if (coverPath) this.cover = this.resolve(coverPath);
    this.isOpen = true;

    this.deliver({ manifest, metadata, spine: this.spine, cover: this.cover, resources: this.resources });
    this.loadNavigation(packaging).then((navigation) => this.deliver({ navigation, pageList: this.pageList }));
    this.loadDisplayOptions(packaging).then((displayOptions) => {
      this.displayOptions = displayOptions;
      this.deliver({ displayOptions });
      this.opening.resolve(this);
    });
  }

  /** A book without a table of contents, or with a broken one, can still be read. */
  async loadNavigation({ toc, navPath, ncxPath }: Packaging): Promise<Navigation> {
    this.navigation = new Navigation(toc);
    this.pageList = new PageList();
    for (const path of [navPath, ncxPath]) {
      if (!path || this.navigation.toc.length) continue;
      await this.readNavigation(path).catch((error) => {
        console.warn(`Cannot read the navigation of the book in ${path}:`, error);
      });
    }
    return this.navigation;
  }

  private reset(): void {
    this.failed = false;
    this.path = this.archive = undefined!;
    this.opening = defer<Book>();
    this.opened = this.opening.promise;
    Object.assign(this, deferParts());
    const parts = Object.values<Promise<unknown>>(this.loaded);
    this.ready = Promise.all(parts);
    // Whoever listens only to "openFailed" must not get an unhandled rejection for each one
    for (const promise of [this.opened, this.ready, ...parts]) promise.catch(() => {});
  }

  private async start(input: BookInput, type: string): Promise<void> {
    this.address = input;
    this.archived = ARCHIVED.includes(type);
    if (this.archived) return this.startArchived(input, type);

    this.url = new Url(type === "directory" ? asDirectory(input as string) : (input as string));
    const path = this.url.Path.toString();
    if (type === "opf") return this.openPackaging(path);
    if (type === "json") return this.openManifest(path);
    return this.openPackaging(await this.openContainer(CONTAINER_PATH));
  }

  private async startArchived(input: BookInput, type: string): Promise<void> {
    this.url = new Url("/", "");
    const data = type === "epub" ? await this.whileAlive(this.fetch(input as string, "binary")) : input;
    return this.openEpub(data, type === "base64" ? type : undefined);
  }

  private deliver(parts: Partial<BookParts>): void {
    for (const [name, part] of Object.entries(parts)) this.loading[name as "cover"].resolve(part as string);
  }

  private createResources({ manifest }: Packaging): Resources {
    return new Resources(manifest, {
      archive: this.archive,
      resolver: this.resolve.bind(this),
      request: this.fetch.bind(this),
      replacements: this.replacementKind(),
    });
  }

  private replacementKind(): string {
    const { archived, storage, settings: { replacements } } = this;
    // A stored book needs them without a connection, even if they are not wanted with one
    if (replacements && !(storage && replacements === "none")) return replacements;
    return archived || storage ? "blobUrl" : "base64";
  }

  private replacesAssets(): boolean {
    const { archived, storage, settings: { replacements } } = this;
    const isWanted = replacements ? replacements !== "none" : archived;
    return isWanted || storage?.online === false;
  }

  /** Takes what a navigation document has, and keeps what it lacks from the one before. */
  private async readNavigation(path: string): Promise<void> {
    const xml = toDocument(await this.load(path), "xhtml");
    const resolve = this.navigationResolver(path);
    const { landmarks } = this.navigation!;
    this.navigation = new Navigation(xml, resolve);
    if (landmarks.length) this.navigation.landmarks = landmarks;
    const pageList = new PageList(xml, resolve);
    if (pageList.pages.length) this.pageList = pageList;
  }

  /** Undefined if the document is with the package: its links are left as they are written. */
  private navigationResolver(navPath: string): HrefResolver | undefined {
    const from = new Path(this.resolve(navPath, false));
    return from.directory === this.path!.directory ? undefined : resolverBetween(from, this.path!);
  }

  /** Only looked at when the package does not give a layout. */
  private async loadDisplayOptions(packaging: Packaging): Promise<DisplayOptions> {
    if (packaging.metadata.layout !== "") return new DisplayOptions();
    const path = this.url!.resolve(IBOOKS_DISPLAY_OPTIONS_PATH);
    // Most books do not have it
    const xml = await this.load(path).then((response) => toDocument(response, "xml")).catch(() => undefined);
    return new DisplayOptions(xml);
  }

  private async fetch(url: string, type?: string | null): Promise<any> {
    return this.request(url, type ?? null, this.settings.requestCredentials, this.settings.requestHeaders);
  }

  /** The same promise, but it stays pending once the book is destroyed: what was waiting for it must not go on. */
  private whileAlive<T>(promise: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      promise.then(
        (value) => this.destroyed || resolve(value),
        (error) => this.destroyed || reject(error),
      );
    });
  }
}

const isInput = (value: unknown): value is BookInput =>
  typeof value === "string" || ArrayBuffer.isView(value) || /(Blob|File|ArrayBuffer)\]$/.test(Object.prototype.toString.call(value));

/** "/books/moby" is a directory as much as "/books/moby/". */
const asDirectory = (address: string): string => (/[?#]|\/$/.test(address) ? address : `${address}/`);

export default Book;
export type { BookOptions } from "./types";
