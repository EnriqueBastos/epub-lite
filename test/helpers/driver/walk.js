import { pictures } from "./pictures.js";
import * as reader from "./reader.js";
import { anything } from "./screen.js";
import { allPieces, pieces, splitHeadings } from "./text.js";
import { truth } from "./truth.js";

const contentOfPage = () => ({ pieces: pieces().map(({ key, text, clipped }) => ({ key, text, clipped })), pictures: pictures(), splitHeadings: splitHeadings() });

const contentOfChapter = () => ({ all: allPieces().map(({ key, text }) => ({ key, text })) });

/** `anything` looks at a few points only, and can miss the single short line of a last page. */
const isBlank = () => !anything() && !pieces().length && !pictures().length;

const isSamePlace = (a, b) => a.start.cfi === b.start.cfi && a.start.index === b.start.index && a.start.displayed.page === b.start.displayed.page;

function visit(previous, withContent) {
  const location = reader.last();
  const isNewChapter = location.start.index !== previous?.location.start.index;
  return {
    location,
    truth: truth(location),
    blank: isBlank(),
    stuck: !!previous && isSamePlace(location, previous.location),
    ...(withContent && contentOfPage()),
    ...(withContent && isNewChapter && contentOfChapter()),
  };
}

const isAtEdge = ({ location }, direction) => !!(direction === "next" ? location.atEnd : location.atStart);

/**
 * Turns pages from the current one to the end of the book, or its start when `direction` is "prev".
 * @param {"next" | "prev"} direction
 * @param {{ limit?: number, content?: boolean }} [options] `content` records the words and pictures of every page
 */
export async function walk(direction, { limit = 400, content = false } = {}) {
  const visits = [visit(null, content)];
  while (visits.length < limit) {
    const previous = visits[visits.length - 1];
    if (previous.stuck || isAtEdge(previous, direction)) break;
    const location = await reader[direction]();
    if (!location || location.error) return [...visits, { location: null, truth: { text: false }, stopped: true }];
    visits.push(visit(previous, content));
  }
  return visits;
}
