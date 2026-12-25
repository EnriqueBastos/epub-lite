/** True, false, or undefined when it cannot be told. */
export type Probe = (index: number) => boolean | undefined;

/** The first index that can be told, from a given one, and what it tells. */
function nextKnown(index: number, end: number, probe: Probe): [number, boolean | undefined] {
  let answer = probe(index);
  while (answer === undefined && ++index < end) answer = probe(index);
  return [index, answer];
}

/** First index in [low, high) for which `probe` is true, or `high`. It has to be false up to some index and true from then on. */
export function firstWhere(low: number, high: number, probe: Probe): number {
  let found = high;
  while (low < high) {
    const middle = (low + high) >> 1;
    const [index, answer] = nextKnown(middle, high, probe);
    if (answer) found = index;
    if (answer === false) low = index + 1;
    else high = middle;
  }
  return found;
}
