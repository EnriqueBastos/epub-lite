export interface CfiStep {
  type: "element" | "text";
  /** Position among the siblings of the same type, from 0. */
  index: number;
  id?: string | null;
  tagName?: string;
}

export interface CfiTerminal {
  offset: number | null;
  assertion?: string | null;
}

export interface CfiComponent {
  steps: CfiStep[];
  terminal: CfiTerminal | null;
}

/** The part of a CFI that is about one chapter; `path` is the common one when it is a range. */
export interface CfiPlace {
  path: CfiComponent;
  range?: boolean;
  start?: CfiComponent | null;
  end?: CfiComponent | null;
}

export const emptyComponent = (): CfiComponent => ({ steps: [], terminal: { offset: null, assertion: null } });

/** The section is always the second step of the base. */
export const spinePositionOf = (base: CfiComponent): number => base.steps[1]?.index ?? -1;

/** Number the standard gives to a step: elements are even, text is odd. */
export const stepNumber = (step: CfiStep): number => step.index * 2 + (step.type === "text" ? 1 : 2);

export const isSameStep = (one?: CfiStep, two?: CfiStep): boolean =>
  !!one && !!two && one.index === two.index && one.id === two.id && one.type === two.type;

/** Below 0 if the first one is earlier in the text. */
export function compareSteps(one: CfiStep[], two: CfiStep[]): number {
  const shared = Math.min(one.length, two.length);
  for (let i = 0; i < shared; i++) {
    const difference = stepNumber(one[i]) - stepNumber(two[i]);
    if (difference) return difference;
  }
  return one.length - two.length;
}

/** The whole way to one side of a range, or to the only place there is. */
export function wayTo(side: "start" | "end", place: CfiPlace): CfiComponent {
  const rest = place.range && place[side];
  return rest ? { steps: place.path.steps.concat(rest.steps), terminal: rest.terminal } : place.path;
}
