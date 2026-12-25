import { blobToDataUrl } from "../file-source";
import { isPage, type BookFile, type BookFiles } from "./files";
import { replaceInCss, replaceInMarkup, type Replace } from "./references";

/** A chapter, or a file that refers to others. */
export interface User {
  url: string;
  /** Whether what it refers to has to be inside it, as data urls. */
  embeds: boolean;
  uses: Set<Asset>;
}

interface Asset extends User {
  key: string;
  type: string;
  isInline: boolean;
  userCount: number;
  /** Url that a page can load; undefined if the file cannot be read. */
  content: Promise<string | undefined>;
}

/** `<a>` and `<area>`, in any namespace. */
const ANCHOR = /^(.*:)?(a|area)$/i;
const RUNS_SCRIPTS = /svg|xml|html/;

/** Chapters are opened by the reader. Any other page would run its scripts as part of the app in a new tab. */
const isLinkKept = (file: BookFile, tag: string): boolean => isPage(file) || (ANCHOR.test(tag) && RUNS_SCRIPTS.test(file.type));

const REFERS_TO_OTHERS = /css|svg|html/;

const keyOf = (url: string, isInline: boolean): string => (isInline ? "data " : "blob ") + url;

function leadsTo(from: User, to: User): boolean {
  const reached = new Set([from]);
  // A Set also goes through what is added to it on the way
  for (const user of reached) for (const asset of user.uses) reached.add(asset);
  return reached.has(to);
}

/** Files in use as object or data urls. Each one is read once, shared, and given back when nobody uses it. */
export class AssetPool {
  private assets = new Map<string, Asset>();

  constructor(private files: BookFiles) {}

  /** Marks a file as used, reading it if nobody did yet. */
  take(file: BookFile, user: User): Promise<string | undefined> {
    const key = keyOf(file.url, user.embeds);
    const asset = this.assets.get(key) ?? this.add(key, file, user.embeds);
    if (!user.uses.has(asset)) {
      user.uses.add(asset);
      asset.userCount++;
    }
    return asset.content;
  }

  /** Gives back all that `user` took. */
  drop(user: User): void {
    for (const asset of user.uses) {
      asset.userCount--;
      if (!asset.userCount) this.remove(asset);
    }
    user.uses.clear();
  }

  /** Replaces the references in the content of `user`, taking what they refer to. */
  replacer(user: User): Replace {
    return (reference, linkedBy) => {
      const file = this.files.locate(reference, user.url);
      if (!file || (linkedBy && isLinkKept(file, linkedBy))) return undefined;
      const known = this.assets.get(keyOf(file.url, user.embeds));
      // Files that wait for each other would wait forever
      if (known && leadsTo(known, user)) return undefined;
      return this.take(file, user).then((url) => (url ? url + file.hash : reference));
    };
  }

  private add(key: string, { url, type }: BookFile, isInline: boolean): Asset {
    // An image cannot load anything, not even object URLs: what an SVG refers to has to be inside
    const embeds = isInline || type.includes("svg");
    const asset: Asset = { key, url, type, isInline, embeds, uses: new Set(), userCount: 0, content: Promise.resolve(undefined) };
    this.assets.set(key, asset);
    asset.content = this.load(asset);
    return asset;
  }

  private remove(asset: Asset): void {
    this.assets.delete(asset.key);
    // Once read, because until then it may still take more files
    asset.content.then((url) => {
      if (url?.startsWith("blob:")) URL.revokeObjectURL(url);
      this.drop(asset);
    });
  }

  private async load(asset: Asset): Promise<string | undefined> {
    try {
      const blob = await (REFERS_TO_OTHERS.test(asset.type) ? this.rewrite(asset) : this.files.blob(asset));
      if (!asset.userCount) return undefined;
      return asset.isInline ? await blobToDataUrl(blob) : URL.createObjectURL(blob);
    } catch (error) {
      if (asset.userCount) console.error(error);
      return undefined;
    }
  }

  private async rewrite(asset: Asset): Promise<Blob> {
    const text = await this.files.text(asset.url);
    const replaceReferences = asset.type.includes("css") ? replaceInCss : replaceInMarkup;
    const content = (await replaceReferences(text, this.replacer(asset))) ?? text;
    if (asset.embeds) this.drop(asset);
    // The text is no longer in the encoding it may declare
    return new Blob([content], { type: `${asset.type};charset=utf-8` });
  }
}
