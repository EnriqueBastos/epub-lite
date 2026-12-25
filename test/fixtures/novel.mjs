import { picture } from "../helpers/png.mjs";
import { assemble } from "./assemble.mjs";
import { BASE_CSS, page, prose, times } from "./markup.mjs";
import { createRandom } from "./random.mjs";

const CHAPTER_NAMES = "The Ferry at Night|A Letter Without a Stamp|Three Lanterns|The Clockmaker’s Cellar|Rain on the Market|The Unfinished Bridge|An Ordinary Winter|What the Sailor Counted|The Locked Drawer|Neighbours|The Longest Staircase|Harbour Lights".split("|");
const LONG_CHAPTER = 5;
const LONG_CHAPTER_PARAGRAPHS = 260;
const SHORT_CHAPTER = 8;
const SHORT_CHAPTER_PARAGRAPHS = 3;
const CHAPTERS_PER_PART = 4;

function paragraphCount(index, random) {
  if (index === LONG_CHAPTER) return LONG_CHAPTER_PARAGRAPHS;
  return index === SHORT_CHAPTER ? SHORT_CHAPTER_PARAGRAPHS : random.int(22, 45);
}

function createPageMarker(pages, href) {
  return () => {
    const number = pages.length + 1;
    pages.push({ href: `${href}#page${number}`, label: String(number) });
    return `<span epub:type="pagebreak" id="page${number}" title="${number}"/>`;
  };
}

function writeChapter(name, index, { random, pages }) {
  const href = `chapter-${String(index + 1).padStart(2, "0")}.xhtml`;
  const paragraphs = paragraphCount(index, random);
  const text = prose(random, { paragraphs, sections: index === SHORT_CHAPTER ? 0 : 2, pageMark: createPageMarker(pages, href) });
  return { href, body: page(name, `<section epub:type="chapter"><h1 id="top">${name}</h1>\n${text}</section>`) };
}

const sectionEntries = (href) => [1, 2].map((number) => ({ href: `${href}#s${number}`, label: `Section ${number}` }));

const chapterEntry = ({ href }, index) => ({ href, label: CHAPTER_NAMES[index], children: index === SHORT_CHAPTER ? [] : sectionEntries(href) });

function tableOfContents(chapters) {
  const entries = chapters.map(chapterEntry);
  return times(chapters.length / CHAPTERS_PER_PART, (part) => {
    const children = entries.slice(part * CHAPTERS_PER_PART, (part + 1) * CHAPTERS_PER_PART);
    return { href: `${children[0].href}#top`, label: `Part ${part + 1}`, children };
  });
}

export function novel() {
  const context = { random: createRandom(11), pages: [] };
  const chapters = CHAPTER_NAMES.map((name, index) => writeChapter(name, index, context));
  const cover = page("Cover", '<div style="text-align:center"><img src="images/cover.png" alt="Cover"/></div>');
  const notes = page("Notes", "<h1>Notes</h1><p>Outside the reading order.</p>");
  return assemble({
    id: "novel",
    title: "The Quiet Harbour",
    cover: "images/cover.png",
    pages: context.pages,
    files: { "css/main.css": BASE_CSS, "images/cover.png": picture(600, 900, 3) },
    chapters: [{ href: "cover.xhtml", body: cover }, ...chapters, { href: "notes.xhtml", linear: "no", body: notes }],
    toc: tableOfContents(chapters),
    landmarks: [{ type: "cover", href: "cover.xhtml", label: "Cover" }, { type: "bodymatter", href: chapters[0].href, label: "Start" }],
  });
}
