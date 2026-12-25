import { readCfi } from "./cfi.js";
import { imagesOnPage } from "./pictures.js";
import { frames } from "./screen.js";
import { allPieces, ordinal, pieces, withoutBlanks } from "./text.js";

const chapterOf = (piece) => frames().find(({ doc }) => doc === piece.node.ownerDocument);

function ordinalOfCfi(cfi, { doc }) {
  const point = readCfi(cfi, doc);
  return point && ordinal(doc, point.node, point.offset);
}

function ordinalsOfPieces() {
  const starts = new Map();
  return allPieces().map(({ node, offset, visible }) => {
    if (!starts.has(node)) starts.set(node, ordinal(node.ownerDocument, node, 0));
    return { visible, at: starts.get(node) + withoutBlanks(node.data.slice(0, offset)).length };
  });
}

function hasPageBreak(ordered, place, { visibleBefore }) {
  const next = ordered.findIndex((piece) => piece.at >= place);
  return next > 0 && ordered[next - 1].visible === visibleBefore && ordered[next].visible !== visibleBefore;
}

/**
 * Beside a float the text on a page can have a hole, when the float goes on overleaf and the text after it does not. The
 * page still starts and ends where the text breaks, though that is not at its first or last visible word.
 */
function findBreaks({ start, end }) {
  const ordered = ordinalsOfPieces();
  return { startsAtBreak: hasPageBreak(ordered, start, { visibleBefore: false }), endsAtBreak: hasPageBreak(ordered, end, { visibleBefore: true }) };
}

const isInside = (value, low, high) => value !== null && value >= low && value <= high;

const isExact = ({ start, end, first, firstLength, last, lastLength }) => isInside(start, first, first + firstLength) && isInside(end, last - lastLength, last);

function pointsAtPicture(cfi) {
  return frames().some((chapter) => {
    const point = readCfi(cfi, chapter.doc);
    return !!point && imagesOnPage(chapter).some((image) => point.node.contains(image));
  });
}

/** Sets the CFIs of a location against the first and last text that can be seen, as places in the text, or against the pictures if there is no text. */
export function truth(location) {
  const visible = pieces();
  if (!visible.length) return { text: false, startsAtPicture: pointsAtPicture(location.start.cfi), endsAtPicture: pointsAtPicture(location.end.cfi) };
  const first = visible[0];
  const last = visible[visible.length - 1];
  const measured = {
    text: true,
    first: ordinal(first.node.ownerDocument, first.node, first.offset),
    firstLength: first.text.length,
    firstText: first.text,
    last: ordinal(last.node.ownerDocument, last.node, last.offset + last.text.length),
    lastLength: last.text.length,
    lastText: last.text,
    start: ordinalOfCfi(location.start.cfi, chapterOf(first)),
    end: ordinalOfCfi(location.end.cfi, chapterOf(last)),
  };
  return isExact(measured) || frames().length > 1 ? measured : { ...measured, ...findBreaks(measured) };
}
