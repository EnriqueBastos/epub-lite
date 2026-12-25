import { frame, sleep } from "./clock.js";
import { act } from "./reader.js";
import { anything } from "./screen.js";

const TIMEOUT = 8000;

/** Looks at every frame from now on. `stop` gives the frames, each with its time and whether it was blank. */
export function watchFrames() {
  const seen = [];
  let running = true;
  const look = () => {
    seen.push({ at: performance.now(), blank: !anything() });
    if (running) requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
  return { stop: () => { running = false; return seen; } };
}

export const blankTime = (seen) => seen.slice(1).reduce((sum, { at }, i) => (seen[i].blank ? sum + at - seen[i].at : sum), 0);

/** Runs an action and counts the frames in which there was nothing to see, until `after` ms later. */
export async function watchBlank(action, after = 300) {
  const watch = watchFrames();
  await frame();
  const result = await act(action, TIMEOUT);
  await sleep(after);
  const seen = watch.stop();
  return { result, frames: seen.length, blankFrames: seen.filter((entry) => entry.blank).length, blankMs: blankTime(seen) };
}
