import { FILM_TIMES } from "./film.mjs";
import { DEVICES, isFraction } from "./scenes.mjs";

const SPREAD_WIDTH = 800;

const percent = (fraction) => `${Math.round(fraction * 100)}%`;

function readingMode({ flow }, { width }) {
  if (flow) return "scrolled";
  return width >= SPREAD_WIDTH ? "pages, two side by side where they fit" : "pages";
}

function describePlace(at) {
  if (typeof at === "string") return at;
  const [chapter, fraction] = at;
  const where = isFraction(chapter) ? `about ${percent(chapter)} into the book` : `chapter ${chapter + 1}`;
  return `${where}, ${fraction ? `text at ${percent(fraction)} of the chapter must be on the page` : "its beginning"}`;
}

const describeFilm = (throttle) => `- Each picture shows what was on screen 0 to ${FILM_TIMES[FILM_TIMES.length - 1]} ms after the reader asked for the change, on a processor slowed down ${throttle} times. The last frame is the result.`;

const QUESTION = "`A.png` and `B.png` show the same scene in two readers. Which one would you rather read in, and why?";

/** What a reviewer is told about a scene. It must not say which library is which. */
export function describeScene(scene, { title, isIdentical, throttle }) {
  const { viewport } = DEVICES[scene.device];
  return [
    `# ${scene.change ? `Film strip: ${scene.change}` : "Page"}`,
    "",
    `- Book: ${title}`,
    `- Screen: ${scene.device}, ${viewport.width}x${viewport.height}`,
    `- Theme: ${scene.theme ?? "light"}`,
    `- Text size: ${scene.fontSize ?? "100%"}`,
    `- Reading mode: ${readingMode(scene, viewport)}`,
    `- Place: ${describePlace(scene.at)}`,
    ...(scene.hasHighlight ? ["- A passage on this page is highlighted in yellow"] : []),
    ...(scene.change ? [describeFilm(throttle)] : []),
    ...(scene.change === "larger text" ? ["- The passage being read at 0 ms should still be on screen at the end."] : []),
    "",
    isIdentical ? "Both pictures are identical, pixel by pixel." : QUESTION,
    "",
  ].join("\n");
}
