/** What HTML collapses. A no-break space is not one of them. */
export const BLANK = /[ \t\r\n\f]/;
const TEXT = /[^ \t\r\n\f]/;

export const hasText = (text: string): boolean => TEXT.test(text);

/** Length without the blanks at the end. */
export function trimmedLength(text: string): number {
  let { length } = text;
  while (length && BLANK.test(text[length - 1])) length--;
  return length;
}

/** First index at or after another whose character matches, or -1. */
export function indexFrom(text: string, pattern: RegExp, start: number): number {
  const index = text.slice(start).search(pattern);
  return index < 0 ? index : start + index;
}

/** First character at or after an index that is not a blank, or -1. */
export const nextText = (text: string, start: number): number => indexFrom(text, TEXT, start);

/** End of the word that goes through an index. */
export function wordEnd(text: string, start: number): number {
  const end = indexFrom(text, BLANK, start);
  return end < 0 ? text.length : end;
}
