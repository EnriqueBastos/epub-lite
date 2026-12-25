import { assemble } from "./assemble.mjs";
import { BASE_CSS, page, paragraph, times } from "./markup.mjs";
import { createRandom } from "./random.mjs";
import { arabic as arabicSentence, chinese, japanese } from "./sentences.mjs";

const ARABIC_SHORT_CHAPTER = 3;

const VERTICAL_CSS = `html { -epub-writing-mode: vertical-rl; -webkit-writing-mode: vertical-rl; writing-mode: vertical-rl; }
/* Some Linux fallback fonts have no vertical metrics, and their characters overlap */
body { line-height: 1.8; margin: 0; font-family: "Hiragino Mincho ProN", "Yu Mincho", IPAGothic, serif; }
p { margin: 0; text-indent: 1em; }
h1 { font-size: 1.5em; margin: 0 1em 0 2em; }`;

function chapterOf({ href, title, paragraphs }, options) {
  const body = `<h1>${title}</h1>\n${paragraphs.map((text) => `<p>${text}</p>`).join("\n")}`;
  return { href, title, body: page(title, body, options) };
}

const tableOfContents = (chapters) => chapters.map(({ href, title }) => ({ href, label: title }));

export function arabic() {
  const random = createRandom(41);
  const chapters = times(5, (i) => {
    const count = i === ARABIC_SHORT_CHAPTER ? 2 : random.int(14, 24);
    const paragraphs = times(count, () => paragraph(random, arabicSentence, { min: 3, max: 6 }));
    return chapterOf({ href: `fasl-${i + 1}.xhtml`, title: `الفصل ${i + 1}`, paragraphs }, { lang: "ar", attributes: ' dir="rtl"' });
  });
  return assemble({ id: "arabic", title: "الميناء الهادئ", language: "ar", direction: "rtl", files: { "css/main.css": `${BASE_CSS}\nbody { direction: rtl; }` }, chapters, toc: tableOfContents(chapters) });
}

export function vertical() {
  const random = createRandom(43);
  const chapters = times(4, (i) => {
    const paragraphs = times(random.int(14, 22), () => paragraph(random, japanese, { min: 2, max: 5, join: "" }));
    return chapterOf({ href: `sho-${i + 1}.xhtml`, title: `第${i + 1}章`, paragraphs }, { lang: "ja" });
  });
  return assemble({ id: "vertical", title: "夜の図書館", language: "ja", direction: "rtl", files: { "css/main.css": VERTICAL_CSS }, chapters, toc: tableOfContents(chapters) });
}

export function cjk() {
  const random = createRandom(47);
  const chapters = times(4, (i) => {
    const paragraphs = times(random.int(8, 12), () => paragraph(random, chinese, { min: 6, max: 22, join: "" }));
    return chapterOf({ href: `zhang-${i + 1}.xhtml`, title: `第${i + 1}章`, paragraphs }, { lang: "zh" });
  });
  return assemble({ id: "cjk", title: "安静的港口", language: "zh", files: { "css/main.css": `${BASE_CSS}\np { text-indent: 2em; line-height: 1.8; }` }, chapters, toc: tableOfContents(chapters) });
}
