import { countOnce } from "./cfi/nodes";
import { EpubCFI } from "./epubcfi";
import { splitByCharacters } from "./locations/characters";
import { firstWhere } from "./mapping/search";
import { Section } from "./section";
import { qs, textNodes } from "./utils/dom";
import { Emitter } from "./utils/emitter";
import { EVENTS } from "./utils/constants";
import type { Spine } from "./spine";
import type { SectionRequest } from "./types";

export interface WordLocation {
  cfi: string;
  wordCount: number;
}

/** Longest that the page is kept busy, in milliseconds. */
const LONGEST_TASK = 12;

/** Splits the book in stretches of the same length, to know how far a place is whatever the size of the screen. */
export class Locations extends Emitter {
  _locations: string[] = [];
  _locationsWords: WordLocation[] = [];
  total = 0;
  /** Characters of each location. */
  break = 150;

  private _current = 0;
  private _currentCfi = "";
  private wordCounter = 0;
  private parsed = new Map<string, EpubCFI>();
  private destroyed = false;

  /**
   * @param pause milliseconds to wait between chapters. Not needed for the page to keep responding: the work is always done
   *   in short stretches
   */
  constructor(public spine: Spine, public request?: SectionRequest, public pause = 0) {
    super();
  }

  /**
   * Goes through the whole book to find the locations. A chapter that cannot be read is left out. If the book is destroyed
   * meanwhile the promise stays pending, so that nobody saves half a list.
   */
  async generate(chars?: number): Promise<string[]> {
    if (chars) this.break = chars;
    const found: string[][] = [];
    await this.eachSection(0, async (section) => void found.push(await this.process(section)));

    this.load(found.flat());
    this.refresh();
    return this._locations;
  }

  /** Locations of one section. */
  async process(section: Section): Promise<string[]> {
    const contents = await this.open(section);
    return countOnce(() => this.parse(contents, section.cfiBase));
  }

  parse(contents: Element, cfiBase: string, chars = this.break): string[] {
    return splitByCharacters(textsOf(contents), cfiBase, chars);
  }

  /** Places every so many words from a CFI on, at most `count`. */
  async generateFromWords(startCfi: string | undefined, wordCount: number, count?: number): Promise<WordLocation[]> {
    const start = startCfi ? new EpubCFI(startCfi) : undefined;
    const found: WordLocation[] = [];
    this.wordCounter = 0;
    await this.eachSection(start?.spinePos ?? 0, async (section) => {
      if (count !== undefined && found.length >= count) return;
      found.push(...this.parseWords(await this.open(section), section, wordCount, start));
    });

    this._locationsWords = found.slice(0, count);
    this.refresh();
    return this._locationsWords;
  }

  parseWords(contents: Element, section: Section, wordCount: number, startCfi?: EpubCFI): WordLocation[] {
    const from = startCfi?.spinePos === section.index ? startCfi : undefined;
    const locations: WordLocation[] = [];
    for (const text of textsOf(contents, from)) {
      let words = this.countWords(text.data);
      while (words > wordCount - this.wordCounter) {
        words -= wordCount - this.wordCounter;
        locations.push({ cfi: new EpubCFI(text, section.cfiBase).toString(), wordCount: this.wordCounter });
        this.wordCounter = 0;
      }
      this.wordCounter += words;
    }
    return locations;
  }

  countWords(text: string): number {
    return text.split(/\s+/).filter(Boolean).length;
  }

  /** Index of the location of a CFI; -1 while there are no locations. */
  locationFromCfi(cfi: string | EpubCFI): number {
    const { length } = this._locations;
    if (!length) return -1;
    const target = new EpubCFI(cfi);
    const location = firstWhere(0, length, (index) => target.compare(this.cfiAt(index), target) >= 0);
    return Math.min(location, this.total);
  }

  /** From 0 to 1; null while there are no locations. */
  percentageFromCfi(cfi: string | EpubCFI): number {
    return this._locations.length ? this.percentageFromLocation(this.locationFromCfi(cfi)) : null!;
  }

  percentageFromLocation(location: number): number {
    return location && this.total ? location / this.total : 0;
  }

  /** CFI of a location; -1 if there is no such location. */
  cfiFromLocation(location: number | string): string | -1 {
    return this._locations[Math.trunc(Number(location))] ?? -1;
  }

  /** CFI at a percentage, from 0 to 1. */
  cfiFromPercentage(percentage: number): string | -1 {
    const cfi = this.cfiFromLocation(Math.min(this.total, Math.ceil(this.total * percentage)));
    if (percentage < 1 || cfi === -1) return cfi;
    // The very end of the book
    const end = new EpubCFI(cfi);
    end.collapse();
    return end.toString();
  }

  /** Takes locations saved before. */
  load(locations: string | string[]): string[] {
    this._locations = typeof locations === "string" ? JSON.parse(locations) : locations;
    this.total = this._locations.length - 1;
    this.parsed.clear();
    return this._locations;
  }

  save(): string {
    return JSON.stringify(this._locations);
  }

  getCurrent(): number {
    return this._current;
  }

  setCurrent(current: string | number): void {
    if (typeof current === "string") this._currentCfi = current;
    else if (typeof current === "number") this._current = current;
    else return;

    if (!this._locations.length) return;
    if (typeof current === "string") this._current = this.locationFromCfi(current);
    this.emit(EVENTS.LOCATIONS.CHANGED, { percentage: this.percentageFromLocation(this._current) });
  }

  /** Index of the location being read. It can be set to an index or to a CFI. */
  get currentLocation(): number {
    return this._current;
  }

  set currentLocation(current: string | number) {
    this.setCurrent(current);
  }

  length(): number {
    return this._locations.length;
  }

  destroy(): void {
    this.destroyed = true;
    this.load([]);
    this._locationsWords = [];
  }

  private cfiAt(index: number): EpubCFI {
    const text = this._locations[index];
    let cfi = this.parsed.get(text);
    if (!cfi) this.parsed.set(text, (cfi = new EpubCFI(text)));
    return cfi;
  }

  private refresh(): void {
    if (this._currentCfi) this.currentLocation = this._currentCfi;
  }

  /** Root of the chapter. It is loaded apart, as the one of the book may be on screen or be unloaded at any moment. */
  private open(section: Section): Promise<Element> {
    if (section.contents) return section.load();
    return new Section({ ...section, linear: "yes" }, section.hooks).load(this.request);
  }

  private async eachSection(from: number, task: (section: Section) => Promise<void>): Promise<void> {
    const breathe = breather(this.pause);
    for (const section of this.spine.spineItems.filter(({ linear, index }) => linear && index >= from)) {
      await breathe();
      await task(section).catch((error) => {
        if (!this.destroyed) console.warn(`No locations for ${section.href}:`, error);
      });
      if (this.destroyed) await new Promise(() => {});
    }
  }
}

/** Text nodes of a chapter, from the place of a CFI on if it is given. */
function textsOf(contents: Element, from?: EpubCFI): Text[] {
  const body = qs(contents.ownerDocument, "body");
  const texts = body ? textNodes(body) : [];
  const start = from?.toRange(contents.ownerDocument);
  return start ? texts.filter((text) => start.comparePoint(text, text.length) >= 0) : texts;
}

/** Gives a function that waits before going on with the work: always if there is a pause, else when it has taken too long. */
function breather(pause: number): () => Promise<void> {
  let busySince = performance.now();
  return async () => {
    if (!pause && performance.now() - busySince <= LONGEST_TASK) return;
    await new Promise((resolve) => setTimeout(resolve, pause));
    busySince = performance.now();
  };
}

export default Locations;
