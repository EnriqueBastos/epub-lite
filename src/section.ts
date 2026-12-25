import { EpubCFI } from "./epubcfi";
import { findText } from "./section/search";
import { toDocument } from "./utils/dom";
import { Hook } from "./utils/hook";
import { request as defaultRequest } from "./utils/request";
import type { LayoutSettings, SearchResult, SectionRequest, SpineItem } from "./types";

export interface SectionHooks {
  /** Run with the parsed document and the section. */
  content: Hook;
  /** Run with the serialized chapter and the section; a hook replaces `section.output`. */
  serialize: Hook;
  /** Runs last, with what the hooks left: gives the chapter with the addresses of its assets replaced. */
  replace?: (output: string, sectionUrl: string) => Promise<string>;
}

/** One item of the spine, in most books a chapter. */
export class Section {
  idref: string;
  linear: boolean;
  properties: string[];
  index: number;
  href: string;
  url: string;
  canonical: string;
  cfiBase: string;
  next: () => Section;
  prev: () => Section;
  hooks: SectionHooks;

  document!: Document;
  contents!: Element;
  output!: string;
  request?: SectionRequest;

  /** What is being done now, to do it once however many ask. */
  private pending: { load?: Promise<Element>; render?: Promise<string> } = {};

  constructor(item: SpineItem, hooks?: SectionHooks) {
    this.idref = item.idref;
    this.linear = item.linear === "yes";
    this.properties = item.properties;
    this.index = item.index;
    this.href = item.href!;
    this.url = item.url!;
    this.canonical = item.canonical!;
    this.next = item.next;
    this.prev = item.prev;
    this.cfiBase = item.cfiBase;
    this.hooks = hooks ?? { serialize: new Hook(this), content: new Hook(this) };
  }

  /** Loads the chapter, unless it already is, and gives its root element. */
  load(request?: SectionRequest): Promise<Element> {
    const { pending } = this;
    if (this.contents && !pending.load) return Promise.resolve(this.contents);
    return (pending.load ??= this.read(request ?? this.request ?? defaultRequest).finally(() => (pending.load = undefined)));
  }

  /** The chapter as text, with the changes made by the hooks. */
  render(request?: SectionRequest): Promise<string> {
    const { pending } = this;
    return (pending.render ??= this.serialize(request).finally(() => (pending.render = undefined)));
  }

  /** Every match of a text, in reading order. See `search`. */
  find(query: string): SearchResult[] {
    return this.search(query);
  }

  /**
   * Every match of a text in the loaded chapter, whatever its case, spacing and inline markup.
   * @param maxSeqEle most text nodes that a match may span
   */
  search(query: string, maxSeqEle = 5): SearchResult[] {
    const root = this.document?.body ?? this.document?.documentElement;
    const matches = root ? findText(root, query, maxSeqEle) : [];
    return matches.map(({ range, excerpt }) => ({ cfi: this.cfiFromRange(range), excerpt }));
  }

  /** The layout of the book with what this chapter changes in its properties, such as `rendition:spread-none`. */
  reconcileLayoutSettings(globalLayout: LayoutSettings): LayoutSettings {
    const { layout, spread, orientation } = globalLayout;
    const settings: LayoutSettings = { layout, spread, orientation };
    for (const property of this.properties) {
      const [, name, value] = /^([^-]+)-(.*)$/.exec(property.replace("rendition:", "")) ?? [];
      if (name) settings[name] = value;
    }
    return settings;
  }

  cfiFromRange(range: Range): string {
    return new EpubCFI(range, this.cfiBase).toString();
  }

  cfiFromElement(element: Element): string {
    return new EpubCFI(element, this.cfiBase).toString();
  }

  unload(): void {
    this.document = this.contents = this.output = undefined!;
    this.pending = {};
  }

  destroy(): void {
    this.unload();
    this.hooks.serialize.clear();
    this.hooks.content.clear();
  }

  private async read(request: SectionRequest): Promise<Element> {
    if (!this.url) throw new Error(`Section "${this.idref}" is not in the manifest`);
    const { pending } = this;
    const doc = toDocument(await request(this.url), "xhtml");
    if (!doc?.documentElement) throw new Error(`Cannot read section ${this.url}`);
    const isStillWanted = pending === this.pending;
    if (isStillWanted) {
      this.document = doc;
      this.contents = doc.documentElement;
    }
    await this.hooks.content.trigger(doc, this);
    return doc.documentElement;
  }

  private async serialize(request?: SectionRequest): Promise<string> {
    const contents = await this.load(request);
    let output = (this.output = new XMLSerializer().serializeToString(contents));
    await this.hooks.serialize.trigger(output, this);
    // Unloading meanwhile clears it
    output = this.output ?? output;
    if (this.hooks.replace) output = this.output = await this.hooks.replace(output, this.url);
    return output;
  }
}

export default Section;
export type { LayoutSettings, SpineItem } from "./types";
