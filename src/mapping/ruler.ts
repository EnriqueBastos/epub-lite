/** Browsers round positions to 1/64px. */
export const SLACK = 0.02;

/** Position in reading direction: a box goes from `near` to `far`, whatever the writing mode. */
export interface Span {
  near: number;
  far: number;
}

/** Whether pages go sideways, and whether they go from right to left. */
export interface Direction {
  horizontal: boolean;
  backwards: boolean;
}

/** Undefined for text that is not shown. */
export type Measure = (node: Text, start?: number, end?: number) => Span | undefined;

export function spanOf({ left, right, top, bottom }: DOMRect, { horizontal, backwards }: Direction): Span {
  if (!horizontal) return { near: top, far: bottom };
  return backwards ? { near: -right, far: -left } : { near: left, far: right };
}

export function createMeasure(document: Document, direction: Direction): Measure {
  const range = document.createRange();
  return (node, start = 0, end = node.length) => {
    range.setStart(node, start);
    range.setEnd(node, end);
    const box = range.getBoundingClientRect();
    return box.width || box.height ? spanOf(box, direction) : undefined;
  };
}
