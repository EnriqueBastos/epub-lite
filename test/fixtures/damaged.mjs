import { picture } from "../helpers/png.mjs";
import { assemble } from "./assemble.mjs";
import { BASE_CSS, escape, page, prose } from "./markup.mjs";
import { createRandom } from "./random.mjs";
import { english } from "./sentences.mjs";

const TAIL = '<p id="tail">The last words are here.</p>';

const brokenChapters = (random) => [
  ["entity.xhtml", page("Named entity", `<h1>Named&nbsp;entity</h1>${prose(random, { paragraphs: 4 })}<p id="tail">The last words &mdash; are here.</p>`)],
  ["unclosed.xhtml", page("Unclosed", `<h1>Unclosed tags</h1><p>One line<br>another line${prose(random, { paragraphs: 4 })}<p id="tail">The last words are here.`)],
  ["ampersand.xhtml", page("Ampersand", `<h1>Salt & pepper</h1>${prose(random, { paragraphs: 4 })}${TAIL}`)],
  ["doctype.xhtml", `\n\n${page("Late declaration", `<h1>Late declaration</h1>${prose(random, { paragraphs: 4 })}${TAIL}`)}`],
  ["self-closing.xhtml", page("Self closing", `<h1>Self closing</h1><script src="missing.js"/><p><a id="anchor"/>${escape(english(random))}</p>${TAIL}`, { head: "\n<title/>" })],
].map(([href, body]) => ({ href, body }));

export function malformed() {
  const random = createRandom(59);
  const good = { href: "good.xhtml", body: page("Well formed", `<h1>Well formed</h1>${prose(random, { paragraphs: 6 })}`) };
  const broken = brokenChapters(random);
  const end = { href: "end.xhtml", body: page("End", "<h1>End</h1><p>The end.</p>") };
  return assemble({ id: "malformed", title: "Broken & Mended", files: { "css/main.css": BASE_CSS }, chapters: [good, ...broken, end], toc: broken.map(({ href }) => ({ href, label: href })) });
}

const image = (id, file) => `<img id="${id}" src="images/${file}.png" alt=""/>`;

const incompleteChapter = (random, name, extra) => page(name, `<h1>${name}</h1>${extra}${prose(random, { paragraphs: 5 })}`, { css: ["css/gone.css", "css/main.css"] });

/** Files that the manifest lists before those that exist, which is what shifts the replacements of epub.js by one. */
const ABSENT_ITEMS = `<item id="gone1" href="images/gone.png" media-type="image/png"/>
<item id="gone2" href="css/gone.css" media-type="text/css"/>`;

export function missing() {
  const random = createRandom(61);
  return assemble({
    id: "missing",
    title: "Missing Parts",
    files: {
      "css/main.css": `${BASE_CSS}\nh1 { color: rgb(120, 20, 20); background: url(../images/gone-too.png); }`,
      "images/one.png": picture(210, 140, 1),
      "images/two.png": picture(120, 230, 2),
    },
    extraManifest: ABSENT_ITEMS,
    chapters: [
      { href: "one.xhtml", body: incompleteChapter(random, "Pictures", `<p>${image("one", "one")}${image("gone", "gone")}${image("two", "two")}</p>`) },
      { href: "two.xhtml", body: incompleteChapter(random, "Unlisted", `<p>${image("unlisted", "unlisted")}${image("two", "two")}</p>`) },
      { href: "lost.xhtml" },
      { href: "four.xhtml", body: incompleteChapter(random, "After the gap", "") },
    ],
    toc: [{ href: "one.xhtml", label: "Pictures" }, { href: "lost.xhtml", label: "Lost" }, { href: "four.xhtml", label: "After the gap" }],
  });
}

/** Each chapter refers to its picture in another of the encodings found in books. */
const NAMED_CHAPTERS = [
  { file: "capítulo uno.xhtml", href: "cap%C3%ADtulo%20uno.xhtml", source: "im%C3%A1genes/foto%20uno.png" },
  { file: "第二章.xhtml", href: "%E7%AC%AC%E4%BA%8C%E7%AB%A0.xhtml", source: "imágenes/foto%20uno.png" },
  { file: "three (3) + more.xhtml", href: "three%20(3)%20+%20more.xhtml", source: "im%C3%A1genes/foto%20uno.png" },
  { file: "четыре.xhtml", href: "четыре.xhtml", source: "im%C3%A1genes/plain.png" },
];

function namedChapter({ file, href, source }, index, random) {
  const next = NAMED_CHAPTERS[(index + 1) % NAMED_CHAPTERS.length].href;
  const body = `<h1 id="título">${file}</h1><p><img id="pic" src="${source}" alt=""/></p>${prose(random, { paragraphs: 8 })}<p><a id="next" href="${next}">Next</a></p>`;
  return { file, href, body: page(file, body) };
}

export function names() {
  const random = createRandom(67);
  return assemble({
    id: "names",
    title: "Names Ünd Paths",
    files: {
      "css/main.css": BASE_CSS,
      "imágenes/foto uno.png": { data: picture(260, 130, 4), href: "im%C3%A1genes/foto%20uno.png" },
      "imágenes/plain.png": { data: picture(140, 140, 6), href: "im%C3%A1genes/plain.png" },
    },
    chapters: NAMED_CHAPTERS.map((chapter, index) => namedChapter(chapter, index, random)),
    toc: NAMED_CHAPTERS.map(({ file, href }) => ({ href, label: file })),
    zipOptions: { descriptors: true, comment: "A comment moves the end record away from the end of the file" },
  });
}
