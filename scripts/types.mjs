import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const RELATIVE_IMPORT = /((?:from|import) ?\(?")(\.{1,2}\/[^"]+)"/g;
const FROM_ESM = 'with { "resolution-mode": "import" }';

const declarationsIn = (directory) =>
  readdirSync(directory, { recursive: true }).filter((name) => name.endsWith(".d.ts")).map((name) => join(directory, name));

/** The `node16` resolution of TypeScript does not find a file without its extension, and gives `any` instead. */
function addExtensions(path) {
  writeFileSync(path, readFileSync(path, "utf8").replace(RELATIVE_IMPORT, '$1$2.js"'));
}

function declareExport(name) {
  if (name === "default") return "declare const main: typeof library.default;\nexport default main;";
  return `export declare const ${name}: typeof library.${name};\nexport type ${name} = library.${name};`;
}

/** The types of an ES module for whoever gets its CommonJS version. */
const commonJsTypes = (module, names) => [
  `import type * as library from "./${module}.js" ${FROM_ESM};`,
  `export type * from "./${module}.js" ${FROM_ESM};`,
  ...names.map(declareExport),
  "",
].join("\n");

export async function finishTypes(directory, modules) {
  declarationsIn(directory).forEach(addExtensions);
  for (const module of modules) {
    const names = Object.keys(await import(`../dist/${module}.js`));
    writeFileSync(join(directory, `${module}.d.cts`), commonJsTypes(module, names));
  }
}
