import type { CfiRange } from "../cfi/describe";
import { EpubCFI } from "../epubcfi";

/**
 * Cuts texts in stretches of `chars` characters. The arithmetic is the one of epub.js, one character skipped after each cut
 * included: the lists that people have saved must be the ones made now.
 */
export function splitByCharacters(texts: Text[], cfiBase: string, chars: number): string[] {
  const stretches = new Stretches(cfiBase, chars);
  const written = texts.filter((text) => text.data.trim());
  for (const text of written) stretches.add(text);
  const last = written[written.length - 1];
  if (last) stretches.close(last, last.length);
  return stretches.cfis;
}

class Stretches {
  cfis: string[] = [];
  private current!: CfiRange;
  /** Characters of the current stretch. */
  private count = 0;

  constructor(private cfiBase: string, private chars: number) {}

  add(text: Text): void {
    if (!this.count) this.open(text, 0);
    if (this.count + text.length < this.chars) this.count += text.length;
    else this.cut(text);
  }

  close(endContainer: Node, endOffset: number): void {
    this.cfis.push(new EpubCFI({ ...this.current, endContainer, endOffset }, this.cfiBase).toString());
    this.count = 0;
  }

  private open(startContainer: Node, startOffset: number): void {
    this.current = { startContainer, startOffset, endContainer: startContainer, endOffset: startOffset };
  }

  private cut(text: Text): void {
    let position = 0;
    while (position < text.length) {
      const missing = this.chars - this.count;
      if (!this.count) this.open(text, ++position);
      const end = position + missing;
      if (end < text.length) this.close(text, end);
      else this.count += text.length - position;
      position = end;
    }
  }
}
