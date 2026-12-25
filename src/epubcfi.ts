import {
  compareSteps, emptyComponent, isSameStep, spinePositionOf, wayTo, type CfiComponent, type CfiPlace, type CfiStep,
} from "./cfi/component";
import { describeNode, describeRange, type CfiRange } from "./cfi/describe";
import { locate } from "./cfi/locate";
import { classInUse, countedNode } from "./cfi/nodes";
import { parseCfi, writeComponent } from "./cfi/text";

/**
 * EPUB canonical fragment identifiers: http://www.idpf.org/epub/linking/cfi/epub-cfi.html
 *
 * The strings are the ones epub.js 0.3 makes, since readers have them saved, even where it departs from the standard: text
 * nodes are counted on their own (the third one is /5, whatever is around it) and ids are not escaped.
 * Not implemented: temporal (~) and spatial (@) offsets.
 */
export class EpubCFI implements CfiPlace {
  str = "";
  base: CfiComponent = emptyComponent();
  /** Index of the section in the spine; -1 if the CFI is not valid. */
  spinePos = 0;
  range = false;
  path: CfiComponent = emptyComponent();
  start: CfiComponent | null = null;
  end: CfiComponent | null = null;

  /**
   * @param cfiFrom string to parse, or place of a document to describe
   * @param base component of the section, see `section.cfiBase`
   * @param ignoreClass elements with this class are taken as if they were not there, only their text
   */
  constructor(cfiFrom?: string | Range | CfiRange | Node | EpubCFI | null, base?: string | CfiComponent, ignoreClass?: string) {
    if (cfiFrom instanceof EpubCFI) return cfiFrom;
    if (base) this.setBase(typeof base === "string" ? parseCfi(base).base : base);
    if (cfiFrom) this.describe(cfiFrom, ignoreClass);
  }

  isCfiString(value: unknown): boolean {
    return typeof value === "string" && value.startsWith("epubcfi(") && value.endsWith(")");
  }

  parse(cfi: string): EpubCFI {
    return new EpubCFI().read(cfi);
  }

  fromRange(range: Range | CfiRange, base?: string | CfiComponent, ignoreClass?: string): EpubCFI {
    return new EpubCFI(range, base, ignoreClass);
  }

  fromNode(node: Node, base?: string | CfiComponent, ignoreClass?: string): EpubCFI {
    return new EpubCFI(node, base, ignoreClass);
  }

  toString(): string {
    const range = this.range && this.start && this.end ? `,${writeComponent(this.start)},${writeComponent(this.end)}` : "";
    return `epubcfi(${writeComponent(this.base)}!${writeComponent(this.path)}${range})`;
  }

  /** Which one is earlier in the text: -1 the first, 1 the second, 0 if they start at the same place. */
  compare(cfiOne: string | EpubCFI, cfiTwo: string | EpubCFI): number {
    const one = new EpubCFI(cfiOne);
    const two = new EpubCFI(cfiTwo);
    const [startOne, startTwo] = [wayTo("start", one), wayTo("start", two)];
    return Math.sign(
      one.spinePos - two.spinePos ||
        compareSteps(startOne.steps, startTwo.steps) ||
        (startOne.terminal?.offset ?? 0) - (startTwo.terminal?.offset ?? 0),
    );
  }

  equalStep(stepA?: CfiStep, stepB?: CfiStep): boolean {
    return isSameStep(stepA, stepB);
  }

  /** Turns a range into one of its ends, by default the last. */
  collapse(toStart = false): void {
    this.path = wayTo(toStart ? "start" : "end", this);
    this.range = false;
  }

  /** Finds the place in a document; null if it is not there. */
  toRange(doc: Document = document, ignoreClass?: string): Range {
    const scope = { doc, ignoreClass: classInUse(doc, ignoreClass) };
    const start = locate(wayTo("start", this), scope);
    if (!start) return null!;
    const range = doc.createRange();
    range.setStart(...start);
    const end = this.range && locate(wayTo("end", this), scope);
    if (end) range.setEnd(...end);
    return range;
  }

  /** Node at the end of some steps. */
  findNode(steps: CfiStep[], doc: Document = document, ignoreClass?: string | null): Node | null {
    return locate({ steps, terminal: null }, { doc, ignoreClass })?.[0] ?? null;
  }

  /** The node that counts for the path instead of `node`; false if it is one to skip. */
  filter(node: Node, ignoreClass?: string): Node | false {
    return countedNode(node, ignoreClass);
  }

  /** Component of a section: position of the spine in the package, then of the section in the spine. */
  generateChapterComponent(spineNodeIndex: number, position: number | string, id?: string | null): string {
    return `/${(spineNodeIndex + 1) * 2}/${(Number(position) + 1) * 2}${id ? `[${id}]` : ""}`;
  }

  private read(cfi: string): this {
    const parsed = parseCfi(cfi);
    this.str = cfi;
    this.setBase(parsed.base);
    this.setPlace(parsed);
    return this;
  }

  private describe(source: string | Range | CfiRange | Node, ignoreClass?: string): void {
    if (this.isCfiString(source)) this.read(source as string);
    else if (typeof source === "object" && "startContainer" in source) this.setPlace(describeRange(source, ignoreClass));
    else if (typeof source === "object" && "nodeType" in source) this.setPlace({ path: describeNode(source, null, ignoreClass) });
    else throw new TypeError("not a valid argument for EpubCFI");
  }

  private setBase(base: CfiComponent): void {
    this.base = base;
    this.spinePos = spinePositionOf(base);
  }

  private setPlace({ path, range = false, start = null, end = null }: CfiPlace): void {
    this.path = path;
    this.range = range;
    this.start = start;
    this.end = end;
  }
}

export default EpubCFI;
