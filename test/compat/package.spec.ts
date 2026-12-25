import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));

const node = (...args: string[]) => execFileSync(process.execPath, args, { cwd: ROOT, encoding: "utf8" }).trim();

const PRINT_TYPES = "console.log(typeof library.default, typeof library.Book, typeof library.EpubCFI, typeof library.Rendition)";

test("imports in Node, where there is no window", () => {
  expect(node("--input-type=module", "-e", `import * as library from "epub-lite"; ${PRINT_TYPES}`)).toBe("function function function function");
  expect(node("--input-type=commonjs", "-e", `const library = require("epub-lite"); ${PRINT_TYPES}`)).toBe("function function function function");
  expect(node("--input-type=module", "-e", 'await import("epub-lite/element"); console.log("ok")')).toBe("ok");
});

test("needs nothing at run time and ships its types", () => {
  const manifest = JSON.parse(readFileSync(`${ROOT}package.json`, "utf8"));
  expect(manifest.dependencies ?? {}).toEqual({});
  expect(manifest.peerDependencies ?? {}).toEqual({});
  const files = [manifest.main, manifest.module, manifest.types, manifest.unpkg, "./dist/element.js", "./dist/types/element.d.ts"];
  for (const file of files) expect(readFileSync(ROOT + file, "utf8").length, file).toBeGreaterThan(0);
});

test("stays within its size", () => {
  expect(node("scripts/size.mjs", "--check")).toContain("within budget");
});
