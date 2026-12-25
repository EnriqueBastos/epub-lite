import { execFileSync } from "node:child_process";
import { rmSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { finishTypes } from "./types.mjs";

rmSync("dist", { recursive: true, force: true });

const common = { bundle: true, minify: true, target: "es2020", sourcemap: false, legalComments: "none", logLevel: "warning" };
const LICENSE_URL = "https://github.com/EnriqueBastos/epub-lite/blob/main/LICENSE";
const banner = { js: `/*! epub-lite | BSD-2-Clause | based on epub.js (c) 2013 FuturePress | ${LICENSE_URL} */` };

/** A dynamic import makes a single file larger, since esbuild has to wrap whatever it leads to. */
const inlineContinuous = {
  name: "inline-continuous",
  setup: ({ onResolve }) => onResolve({ filter: /\/load-continuous$/ }, () => ({ path: resolve("src/managers/load-continuous.inline.ts") })),
};
const singleFile = { ...common, banner, plugins: [inlineContinuous] };

/** CommonJS has no code splitting: the element takes the reader from the file next to it. */
const externalIndex = {
  name: "external-index",
  setup: ({ onResolve }) => onResolve({ filter: /^\.\/index$/ }, () => ({ path: "./index.cjs", external: true })),
};

await Promise.all([
  // ESM with the shared code split out, so `epub-lite` and `epub-lite/element` never load the reader twice
  build({ ...common, banner, entryPoints: ["src/index.ts", "src/element.ts"], format: "esm", splitting: true, outdir: "dist", chunkNames: "chunk-[hash]" }),
  build({ ...singleFile, entryPoints: ["src/index.ts"], format: "cjs", outfile: "dist/index.cjs" }),
  build({ ...common, banner, plugins: [externalIndex], entryPoints: ["src/element.ts"], format: "cjs", outfile: "dist/element.cjs" }),
  build({ ...singleFile, entryPoints: ["src/global.ts"], format: "iife", outfile: "dist/epub.min.js" }),
]);

execFileSync("node_modules/.bin/tsc", ["--emitDeclarationOnly", "--declaration"], { stdio: "inherit" });
await finishTypes("dist/types", ["index", "element"]);
