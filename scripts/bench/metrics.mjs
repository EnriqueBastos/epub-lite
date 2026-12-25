const NOISE = 0.05;

export const METRICS = [
  { key: "open", label: "open → first page painted", unit: "ms" },
  { key: "openBlocked", label: "  main thread blocked while opening (long tasks)", unit: "ms" },
  { key: "openLongest", label: "  longest task while opening", unit: "ms" },
  { key: "turnRelocated", label: "page turn → relocated", unit: "ms", digits: 1 },
  { key: "turnPainted", label: "page turn → painted", unit: "ms", digits: 1 },
  { key: "turnWork", label: "  main thread work per page turn", unit: "ms", digits: 2 },
  { key: "jump", label: "jump to a far chapter → painted", unit: "ms" },
  { key: "jumpBlank", label: "  blank time", unit: "ms" },
  { key: "nextChapter", label: "next chapter, reader paused 1 s → painted", unit: "ms" },
  { key: "nextChapterBlank", label: "  blank time", unit: "ms" },
  { key: "nextChapterLongest", label: "  longest task in it and in the second after it", unit: "ms" },
  { key: "hastyChapter", label: "next chapter, as soon as a chapter is shown → painted", unit: "ms" },
  { key: "hastyChapterBlank", label: "  blank time", unit: "ms" },
  { key: "previousChapter", label: "back into the previous chapter → painted", unit: "ms" },
  { key: "previousChapterBlank", label: "  blank time", unit: "ms" },
  { key: "largerText", label: "larger text in the longest chapter → painted", unit: "ms" },
  { key: "largerTextBlank", label: "  blank time", unit: "ms" },
  { key: "largerTextLongest", label: "  longest task in it and in the second after it", unit: "ms" },
  { key: "locations", label: "locations.generate(1600)", unit: "ms" },
  { key: "heap", label: "JS heap with the book open", unit: "MB", digits: 2 },
  { key: "blobs", label: "blob URLs alive with the book open", unit: "" },
  { key: "blobSize", label: "  their size", unit: "KB" },
];

export function median(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  return (sorted[(sorted.length - 1) >> 1] + sorted[sorted.length >> 1]) / 2;
}

export const mediansOf = (samples) => Object.fromEntries(METRICS.map(({ key }) => [key, median(samples.map((sample) => sample[key]))]));

const format = (value, { unit, digits = 0 }) => (value === null ? "-" : `${value.toFixed(digits)} ${unit}`.trim());

function describeChange(theirs, mine) {
  if (theirs === null || mine === null) return "-";
  if (theirs === mine) return "=";
  if (mine === 0) return "gone";
  if (theirs === 0) return "NEW";
  if (Math.abs(mine - theirs) <= NOISE * Math.max(mine, theirs)) return "about equal";
  return mine < theirs ? `${(theirs / mine).toFixed(1)}x less` : `${(mine / theirs).toFixed(1)}x MORE`;
}

export const benchTable = (title, { original, ours }) => [
  [title, "epub.js", "epub-lite", "change"],
  ...METRICS.map((metric) => {
    const [theirs, mine] = [original[metric.key], ours[metric.key]];
    return [metric.label, format(theirs, metric), format(mine, metric), describeChange(theirs, mine)];
  }),
];
