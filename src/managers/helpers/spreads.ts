import type Section from "../../section";

export type Way = 1 | -1;

export interface SpreadPages {
  sections: Section[];
  blankPages: number;
}

type Slot = "first" | "second" | "alone" | undefined;

/** Half a page at each side. */
const CENTERED = 0.5;

export const adjacent = (section: Section, way: Way): Section | undefined => (way > 0 ? section.next() : section.prev());

/** The two pages of a fixed layout that face each other, or the one that has no pair. */
export function spreadOf(section: Section, direction?: string): SpreadPages {
  const cover = firstSection(section);
  let current: Section | undefined = cover;
  while (current) {
    const slot = slotOf(current, direction) ?? (current === cover ? "alone" : undefined);
    const next: Section | undefined = current.next();
    const sections: Section[] = next && canPair(slot, slotOf(next, direction)) ? [current, next] : [current];
    if (sections.includes(section)) return { sections, blankPages: blankPagesBefore(slot) };
    current = sections[sections.length - 1].next();
  }
  return { sections: [section], blankPages: CENTERED };
}

function firstSection(section: Section): Section {
  let first = section;
  for (let previous = first.prev(); previous; previous = first.prev()) first = previous;
  return first;
}

function slotOf(section: Section, direction?: string): Slot {
  const side = section.properties.map((name) => /page-spread-(\w+)$/.exec(name)?.[1]).find(Boolean);
  if (!side) return undefined;
  if (side === "center") return "alone";
  return (side === "left") === (direction !== "rtl") ? "first" : "second";
}

function canPair(slot: Slot, nextSlot: Slot): boolean {
  return slot !== "alone" && slot !== "second" && nextSlot !== "alone" && nextSlot !== "first";
}

function blankPagesBefore(slot: Slot): number {
  if (slot === "alone") return CENTERED;
  return slot === "second" ? 1 : 0;
}
