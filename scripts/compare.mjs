// node scripts/compare.mjs [book.epub | fixture name ...] --out DIR --key FILE [--film] [--throttle 4] [--only 01,02]
// Puts the same scenes of both libraries side by side for a blind review: DIR/NN/A.png, B.png and scene.md, with A and B
// at random. FILE gets the answers, and must stay out of the sight of the reviewers.
import { randomInt } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { decode } from "../test/helpers/png.mjs";
import { startServer } from "../test/helpers/server.mjs";
import { describeScene } from "./compare/describe.mjs";
import { takeFilm } from "./compare/film.mjs";
import { defaultBooks, scenesOf } from "./compare/scenes.mjs";
import { takeStill } from "./compare/stage.mjs";

const USAGE = "Usage: node scripts/compare.mjs [books...] --out DIR --key FILE [--film] [--throttle 4] [--only 01,02]";
const SCENE_DIRECTORY = /^\d{2,}$/;
/** The real times would tell which picture was taken first. */
const NEUTRAL_TIME = new Date("2024-01-01T00:00:00Z");

function readOptions() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: "string" }, key: { type: "string" }, film: { type: "boolean", default: false }, throttle: { type: "string", default: "4" }, only: { type: "string" } },
  });
  if (!values.out || !values.key) throw new Error(USAGE);
  const [out, key] = [resolve(values.out), resolve(values.key)];
  if (!relative(out, key).startsWith("..")) throw new Error("The key must not be inside the directory the reviewers see");
  return { out, key, isFilm: values.film, throttle: Number(values.throttle), only: values.only?.split(","), books: positionals.length ? positionals : defaultBooks(values.film) };
}

function prepareDirectories({ out, key }) {
  const previous = existsSync(out) ? readdirSync(out) : [];
  const foreign = previous.find((name) => !SCENE_DIRECTORY.test(name));
  if (foreign) throw new Error(`${out} has files that are not scenes, such as ${foreign}: choose another directory`);
  previous.forEach((name) => rmSync(join(out, name), { recursive: true }));
  mkdirSync(out, { recursive: true });
  mkdirSync(dirname(key), { recursive: true });
}

/** The scenes of all the books, numbered as in a full run also when `only` picks some. */
function listScenes({ books, isFilm, only }, server) {
  const named = books.map((source) => (existsSync(source) ? server.add(source) : source));
  const scenes = named.flatMap((book) => scenesOf(book, isFilm).map((scene) => ({ book, scene })));
  return scenes.map((entry, i) => ({ ...entry, number: String(i + 1).padStart(2, "0") })).filter(({ number }) => !only || only.includes(number));
}

function hasSamePixels(a, b) {
  const [first, second] = [decode(a), decode(b)];
  return first.width === second.width && first.height === second.height && first.pixels.equals(second.pixels);
}

const titleOf = (book) => book.replace(/^g(\d+)$/, "public domain book $1");

function writeScene(directory, files) {
  mkdirSync(directory);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(directory, name), content);
    utimesSync(join(directory, name), NEUTRAL_TIME, NEUTRAL_TIME);
  }
}

async function shoot(tools, { book, scene, number }, { out, isFilm, throttle }) {
  const shots = isFilm ? await takeFilm(tools, scene, { book, throttle }) : await takeStill(tools, scene, book);
  const [A, B] = randomInt(2) ? ["original", "ours"] : ["ours", "original"];
  const isIdentical = hasSamePixels(shots.original.image, shots.ours.image);
  writeScene(join(out, number), { "A.png": shots[A].image, "B.png": shots[B].image, "scene.md": describeScene(scene, { title: titleOf(book), isIdentical, throttle }) });
  console.log(`${number} ${book} ${JSON.stringify(scene)}${isIdentical ? "  identical" : ""}`);
  return { scene: number, book, ...scene, A, B, isIdentical, failed: { original: shots.original.failed, ours: shots.ours.failed } };
}

async function main() {
  const options = readOptions();
  prepareDirectories(options);
  const tools = { server: await startServer(), browser: await chromium.launch() };
  const answers = [];
  for (const entry of listScenes(options, tools.server)) answers.push(await shoot(tools, entry, options));
  await tools.browser.close();
  await tools.server.close();
  writeFileSync(options.key, JSON.stringify(answers, null, 1));
  console.log(`${answers.length} scenes in ${options.out}, ${answers.filter((answer) => answer.isIdentical).length} identical. Answers in ${options.key}`);
}

await main();
