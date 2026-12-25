import { malformed, missing, names } from "./fixtures/damaged.mjs";
import { epub2, fixed } from "./fixtures/formats.mjs";
import { illustrated } from "./fixtures/illustrated.mjs";
import { novel } from "./fixtures/novel.mjs";
import { arabic, cjk, vertical } from "./fixtures/scripts.mjs";
import { typography } from "./fixtures/typography.mjs";

const BUILDERS = { novel, illustrated, typography, arabic, vertical, cjk, fixed, epub2, malformed, missing, names };

export const fixtureNames = Object.keys(BUILDERS);

const built = new Map();

/** @returns {{ name: string, title: string, bytes: Buffer, files: Record<string, Buffer>, chapters: { href: string, linear: boolean }[] }} */
export function fixture(name) {
  if (!built.has(name)) built.set(name, BUILDERS[name]());
  return built.get(name);
}
