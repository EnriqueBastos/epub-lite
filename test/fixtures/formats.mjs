import { picture } from "../helpers/png.mjs";
import { assemble } from "./assemble.mjs";
import { BASE_CSS, page, prose, times } from "./markup.mjs";
import { createRandom } from "./random.mjs";

const XHTML_11 = '<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.1//EN" "http://www.w3.org/TR/xhtml11/DTD/xhtml11.dtd">';
const PART_NAMES = ["The Ferry at Night", "A Letter Without a Stamp", "Three Lanterns", "The Clockmaker’s Cellar", "Rain on the Market"];
const FIXED_PAGES = 8;

const FIXED_CSS = `html, body { margin: 0; padding: 0; width: 600px; height: 800px; }
img { position: absolute; left: 0; top: 0; width: 600px; height: 800px; }
p { position: absolute; margin: 0; padding: 6px 10px; background: #fff; font: 24px sans-serif; }`;

const FIXED_METADATA = `<meta property="rendition:layout">pre-paginated</meta>
<meta property="rendition:spread">auto</meta>
<meta property="rendition:orientation">auto</meta>`;

const fixedPageBody = (number) => `<img src="images/page-${number}.png" alt=""/><p style="left:60px;top:80px">Page ${number}, top left</p><p style="right:60px;bottom:40px">Bottom right of ${number}</p>`;

const fixedPage = (number) => ({
  href: `page-${number}.xhtml`,
  properties: number % 2 ? "page-spread-right" : "page-spread-left",
  body: page(`Page ${number}`, fixedPageBody(number), { css: ["css/fixed.css"], head: '\n<meta name="viewport" content="width=600, height=800"/>' }),
});

export function fixed() {
  const chapters = times(FIXED_PAGES, (i) => fixedPage(i + 1));
  const pictures = Object.fromEntries(times(FIXED_PAGES, (i) => [`images/page-${i + 1}.png`, picture(600, 800, i + 60)]));
  return assemble({
    id: "fixed",
    title: "Fixed Pages",
    files: { ...pictures, "css/fixed.css": FIXED_CSS },
    chapters,
    toc: chapters.map(({ href }, i) => ({ href, label: `Page ${i + 1}` })),
    metadata: FIXED_METADATA,
  });
}

function writePart(name, number, random) {
  const body = `<h1>${name}</h1><p><img src="../images/small.png" alt=""/></p>\n${prose(random, { paragraphs: 14, sections: 1 })}`;
  const document = page(`Part ${number}`, body, { doctype: XHTML_11, css: ["../css/main.css"] });
  return { href: `text/part${number}.html`, body: document.replace(/ xmlns:epub="[^"]+"/, "") };
}

export function epub2() {
  const random = createRandom(53);
  const chapters = PART_NAMES.map((name, i) => writePart(name, i + 1, random));
  return assemble({
    id: "epub2",
    title: "An Older Format",
    version: 2,
    folder: "",
    cover: "images/cover.png",
    files: { "css/main.css": BASE_CSS, "images/cover.png": picture(300, 450, 8), "images/small.png": picture(200, 100, 12) },
    chapters,
    toc: chapters.map(({ href }, i) => ({ href, label: PART_NAMES[i], children: [{ href: `${href}#s1`, label: "Second half" }] })),
  });
}
