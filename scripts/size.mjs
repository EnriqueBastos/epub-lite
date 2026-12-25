import { existsSync, lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { printTable } from "./table.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const MODULES = join(ROOT, "node_modules");
const BUDGET = 45 * 1024;
const ALWAYS_PACKED = ["package.json", "README.md", "LICENSE"];

/** The global build of epub.js does not work without JSZip next to it. */
const GLOBAL_BUILDS = {
  original: ["node_modules/epubjs/dist/epub.min.js", "node_modules/jszip/dist/jszip.min.js"],
  ours: ["dist/epub.min.js"],
};

function globalBuild(lib) {
  const files = GLOBAL_BUILDS[lib].map((path) => readFileSync(join(ROOT, path)));
  const total = (measure) => files.reduce((sum, file) => sum + measure(file).length, 0);
  return { min: total((file) => file), gzip: total((file) => gzipSync(file, { level: 9 })), brotli: total((file) => brotliCompressSync(file)) };
}

const readManifest = (name) => JSON.parse(readFileSync(join(MODULES, name, "package.json"), "utf8"));

/** The names of a package and of everything it installs with it. */
function installedPackages(name, found = new Set()) {
  if (found.has(name) || !existsSync(join(MODULES, name))) return found;
  found.add(name);
  Object.keys(readManifest(name).dependencies ?? {}).forEach((dependency) => installedPackages(dependency, found));
  return found;
}

/** Bytes of the files of a package, without the packages nested in it. */
function directorySize(path) {
  const stat = lstatSync(path);
  if (!stat.isDirectory()) return stat.size;
  const names = readdirSync(path).filter((name) => name !== "node_modules");
  return names.reduce((sum, name) => sum + directorySize(join(path, name)), 0);
}

function originalInstall() {
  const names = [...installedPackages("epubjs")];
  const sizes = names.map((name) => directorySize(join(MODULES, name)));
  return { unpacked: sizes[0], withDependencies: sizes.reduce((sum, size) => sum + size, 0), packages: names.length };
}

/** What `npm pack` puts in the package, without running it: it would build again. */
function ourInstall() {
  const { files } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const packed = [...files, ...ALWAYS_PACKED].map((name) => join(ROOT, name)).filter(existsSync);
  const unpacked = packed.reduce((sum, path) => sum + directorySize(path), 0);
  return { unpacked, withDependencies: unpacked, packages: 1 };
}

export const measureSizes = () => ({
  original: { ...globalBuild("original"), ...originalInstall() },
  ours: { ...globalBuild("ours"), ...ourInstall() },
});

const kilobytes = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

const sizeRow = (label, { min, gzip, brotli, unpacked, withDependencies, packages }) => [label, ...[min, gzip, brotli, unpacked].map(kilobytes), `${kilobytes(withDependencies)} (${packages})`];

export const sizeTable = ({ original, ours }) => [
  ["global build", "min", "gzip", "brotli", "npm unpacked", "installed (packages)"],
  sizeRow("epub.js 0.3.93 + JSZip", original),
  sizeRow("epub-lite", ours),
];

function checkBudget() {
  const { gzip } = globalBuild("ours");
  const isWithin = gzip <= BUDGET;
  console.log(`dist/epub.min.js: ${gzip} bytes gzip, ${isWithin ? "within budget" : "OVER BUDGET"} (${BUDGET})`);
  if (!isWithin) process.exitCode = 1;
}

const isRunDirectly = process.argv[1] === fileURLToPath(import.meta.url);
if (isRunDirectly && process.argv.includes("--check")) checkBudget();
else if (isRunDirectly) printTable(sizeTable(measureSizes()));
