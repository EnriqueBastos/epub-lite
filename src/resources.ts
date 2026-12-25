import { AssetPool, type User } from "./resources/asset-pool";
import { BookFiles, type BookFile, type FilesOptions, type ManifestItem } from "./resources/files";
import { replaceInMarkup } from "./resources/references";
import { lookup } from "./utils/mime";
import { relativePath } from "./utils/path";

export type { ManifestItem } from "./resources/files";

export interface ResourcesOptions extends FilesOptions {
  /** "blobUrl", "base64" or "none". */
  replacements?: string;
}

/** Who uses the files that were asked for by name and not by a chapter. */
const NO_SECTION = "";

const isChapter = ({ type }: ManifestItem): boolean => type === "application/xhtml+xml" || type === "text/html";
const hrefsOf = (items: ManifestItem[]): string[] => items.map(({ href }) => href);

/**
 * Gives the chapters of an archived book access to its images, styles and fonts, which have no address a browser can load.
 * Each file is read when a chapter that is going to be shown needs it, and given back when none does.
 */
export class Resources {
  settings: ResourcesOptions & { replacements: string };
  manifest: Record<string, ManifestItem> = {};
  resources: ManifestItem[] = [];
  html: ManifestItem[] = [];
  assets: ManifestItem[] = [];
  css: ManifestItem[] = [];
  urls: string[] = [];
  cssUrls: string[] = [];
  /** Same order as `urls`; undefined where the file could not be read. Empty until `replacements()` is called. */
  replacementUrls: (string | undefined)[] = [];

  private files: BookFiles;
  private pool: AssetPool;
  private users = new Map<string, User>();

  constructor(manifest: Record<string, ManifestItem>, options: ResourcesOptions = {}) {
    this.settings = { ...options, replacements: options.replacements || "base64" };
    this.files = new BookFiles(this.settings);
    this.pool = new AssetPool(this.files);
    this.process(manifest);
  }

  process(manifest: Record<string, ManifestItem>): void {
    this.manifest = manifest;
    this.resources = Object.values(manifest);
    this.html = this.resources.filter(isChapter);
    this.assets = this.resources.filter((item) => !isChapter(item));
    this.css = this.resources.filter(({ type }) => type === "text/css");
    this.urls = hrefsOf(this.assets);
    this.cssUrls = hrefsOf(this.css);
    this.replacementUrls = [];
    this.files.list(this.resources);
  }

  /**
   * Replaces the references of a chapter to other files of the book. The files stay available until
   * `release(sectionUrl)`, or until the chapter is substituted again without them.
   */
  async substitute(content: string, sectionUrl = this.files.resolve("_")): Promise<string> {
    if (this.settings.replacements === "none") return content;
    const previous = this.users.get(sectionUrl);
    // Registered before waiting for anything, so that a release that comes meanwhile is not lost
    const replaced = replaceInMarkup(content, this.pool.replacer(this.addUser(sectionUrl)));
    // After taking the new ones: what both need is not read twice
    if (previous) this.pool.drop(previous);
    return (await replaced) ?? content;
  }

  /** Gives back the files that no other chapter uses. */
  release(sectionUrl: string): void {
    const user = this.users.get(sectionUrl);
    this.users.delete(sectionUrl);
    if (user) this.pool.drop(user);
  }

  /** Url that a page can load for a file of the book. It lives until `destroy`. */
  async createUrl(url: string): Promise<string> {
    const created = await this.hold({ url, type: lookup(url) });
    if (!created) throw new Error(`File not found: ${url}`);
    return created;
  }

  /** Reads every file of the book, which is slow and seldom needed: `substitute` reads what it uses. */
  async replacements(): Promise<(string | undefined)[]> {
    if (this.settings.replacements === "none") return this.urls;
    return (this.replacementUrls = await Promise.all(this.urls.map((href) => this.get(href))));
  }

  /** Same as `replacements`, only for the style sheets. */
  async replaceCss(): Promise<void> {
    const replace = async (href: string) => {
      this.replacementUrls[this.urls.indexOf(href)] = await this.get(href);
    };
    await Promise.all(this.cssUrls.map(replace));
  }

  relativeTo(absolute: string, resolver = (path: string) => this.files.resolve(path)): string[] {
    const directory = absolute.slice(0, absolute.lastIndexOf("/") + 1);
    return this.urls.map((href) => relativePath(directory, resolver(href)));
  }

  /** Url that a page can load for a path of the manifest; undefined if it is not there. */
  get(path: string): Promise<string | undefined> | undefined {
    const item = this.assets.find(({ href }) => href === path);
    return item && this.hold(this.files.fileOf(item));
  }

  destroy(): void {
    for (const sectionUrl of [...this.users.keys()]) this.release(sectionUrl);
    this.process({});
  }

  private addUser(url: string): User {
    const user = { url, embeds: this.settings.replacements === "base64", uses: new Set<never>() };
    this.users.set(url, user);
    return user;
  }

  private hold(file: BookFile): Promise<string | undefined> {
    return this.pool.take(file, this.users.get(NO_SECTION) ?? this.addUser(NO_SECTION));
  }
}

export default Resources;
