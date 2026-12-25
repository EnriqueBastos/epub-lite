// node scripts/bench.mjs [book.epub | fixture name ...] [--runs 7] [--quick] [--no-size] [--out FILE]
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { startServer } from "../test/helpers/server.mjs";
import { benchTable, mediansOf } from "./bench/metrics.mjs";
import { measureSizes, sizeTable } from "./size.mjs";
import { printTable } from "./table.mjs";

const SCENARIO = fileURLToPath(new URL("bench/scenario.js", import.meta.url));
const DEFAULT_BOOKS = ["novel", "illustrated", "typography", "arabic", "cjk"];
const LIBRARIES = ["original", "ours"];
const VIEWPORT = { width: 390, height: 844 };
const MEGABYTE = 2 ** 20;

function readOptions() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { runs: { type: "string", default: "7" }, quick: { type: "boolean" }, "no-size": { type: "boolean" }, out: { type: "string", default: ".cache/bench.json" } },
  });
  return { books: positionals.length ? positionals : DEFAULT_BOOKS, runs: Number(values.runs), throttles: values.quick ? [4] : [1, 4], hasSizes: !values["no-size"], out: values.out };
}

async function readMemory(page, client) {
  await client.send("HeapProfiler.collectGarbage");
  const { usedSize } = await client.send("Runtime.getHeapUsage");
  const { live, bytes } = await page.evaluate(() => window.T.blobs());
  return { heap: usedSize / MEGABYTE, blobs: live, blobSize: bytes / 1024 };
}

async function readTaskTime(client) {
  const { metrics } = await client.send("Performance.getMetrics");
  return metrics.find(({ name }) => name === "TaskDuration").value * 1000;
}

async function preparePage(context, address) {
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send("Performance.enable");
  await page.exposeFunction("measureMemory", () => readMemory(page, client));
  await page.exposeFunction("taskTime", () => readTaskTime(client));
  await page.goto(address);
  await page.addScriptTag({ path: SCENARIO, type: "module" });
  await page.waitForFunction(() => window.measureReader);
  return { page, client };
}

/** One reading of a book, in a browser context of its own. */
async function takeSample({ browser, server }, { lib, book, throttle }) {
  const context = await browser.newContext({ viewport: VIEWPORT });
  try {
    const { page, client } = await preparePage(context, server.host(lib));
    await client.send("Emulation.setCPUThrottlingRate", { rate: throttle });
    return await page.evaluate((url) => window.measureReader(url), server.book(book));
  } finally {
    await context.close();
  }
}

/** Takes turns between the libraries, so that what else the machine does falls on both alike. */
function* interleave(runs) {
  for (let run = 0; run < runs; run++) for (const lib of run % 2 ? [...LIBRARIES].reverse() : LIBRARIES) yield lib;
}

async function sampleBook(tools, { book, throttle, runs }) {
  const samples = { original: [], ours: [] };
  const failures = [];
  // The first run of each only warms up the caches of the machine
  for (const lib of LIBRARIES) await takeSample(tools, { lib, book, throttle }).catch(() => {});
  for (const lib of interleave(runs)) {
    await takeSample(tools, { lib, book, throttle }).then(
      (sample) => samples[lib].push(sample),
      (error) => failures.push(`${lib}: ${error.message.split("\n")[0]}`),
    );
  }
  return { samples, failures, medians: { original: mediansOf(samples.original), ours: mediansOf(samples.ours) } };
}

function printBook(title, { medians, failures }) {
  printTable(benchTable(title, medians));
  for (const failure of failures) console.log(`FAILED RUN, ${failure}`);
  console.log();
}

async function benchBooks(tools, { books, throttles, runs }) {
  const results = {};
  for (const source of books) {
    const book = existsSync(source) ? tools.server.add(source) : source;
    results[book] = {};
    for (const throttle of throttles) {
      const result = await sampleBook(tools, { book, throttle, runs });
      printBook(`${book}, CPU ${throttle}x slower, median of ${runs}`, result);
      results[book][`${throttle}x`] = result;
    }
  }
  return results;
}

function saveReport(path, report) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(report, null, 1));
  console.log(`\nSamples in ${path}`);
}

async function main() {
  const options = readOptions();
  const tools = { server: await startServer(), browser: await chromium.launch() };
  const report = { date: new Date().toISOString(), runs: options.runs, viewport: VIEWPORT, browser: tools.browser.version(), results: await benchBooks(tools, options) };
  await tools.browser.close();
  await tools.server.close();
  if (options.hasSizes) {
    report.sizes = measureSizes();
    printTable(sizeTable(report.sizes));
  }
  saveReport(options.out, report);
}

await main();
