import type { ContinuousViewManager } from "./continuous";

/** Apart, for bundlers to leave it out of the first download. The builds in one file use `load-continuous.inline`. */
export const loadContinuousManager = async (): Promise<typeof ContinuousViewManager> =>
  (await import("./continuous")).ContinuousViewManager;
