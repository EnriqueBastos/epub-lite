import { emptyComponent, stepNumber, type CfiComponent, type CfiPlace, type CfiStep } from "./component";

// Delimiter, value and assertion. An assertion ends in a "]" that is followed by another delimiter, as ids may have a "]".
// One without an end takes the rest of the text: to look for another way of reading it would take for ever
const TOKEN = /([/:!,]?)([^/:!,[]*)(?:\[((?:\^[^]|[^])*?)(?:\](?=[/:!,]|$)|$))?/g;
const WRAPPER = /^epubcfi\((.*)\)$/s;

/** Reads a whole CFI, or only the base of a section. */
export function parseCfi(cfi: string): CfiPlace & { base: CfiComponent } {
  const [base, path = emptyComponent(), ...ends] = splitComponents(cfi);
  return ends.length === 2 ? { base, path, range: true, start: ends[0], end: ends[1] } : { base, path };
}

export function writeComponent({ steps, terminal }: CfiComponent): string {
  const path = steps.map((step) => stepNumber(step) + (step.id ? `[${step.id}]` : "")).join("/");
  const offset = terminal?.offset != null ? `:${terminal.offset}` : "";
  const assertion = terminal?.assertion != null ? `[${terminal.assertion}]` : "";
  return `/${path}${offset}${assertion}`;
}

function splitComponents(cfi: string): CfiComponent[] {
  let current = emptyComponent();
  const components = [current];
  for (const [, delimiter, value, assertion] of cfi.replace(WRAPPER, "$1").matchAll(TOKEN)) {
    if (delimiter === "!" || delimiter === ",") components.push((current = emptyComponent()));
    const number = parseInt(value);
    if (delimiter === ":") current.terminal = { offset: isNaN(number) ? null : number, assertion };
    else if (!isNaN(number)) current.steps.push(stepFrom(number, assertion));
  }
  return components;
}

function stepFrom(number: number, id?: string): CfiStep {
  const isTextStep = number % 2 !== 0;
  return { type: isTextStep ? "text" : "element", index: isTextStep ? (number - 1) / 2 : number / 2 - 1, id: id || null };
}
