import { pixelFont } from "../helpers/font.mjs";
import { picture } from "../helpers/png.mjs";
import { assemble } from "./assemble.mjs";
import { BASE_CSS, englishText, page, prose, times } from "./markup.mjs";
import { createRandom } from "./random.mjs";

const PLATE_SIZES = [[320, 240], [1600, 900], [300, 1800], [900, 1300], [48, 48], [800, 800], [2000, 300], [640, 360], [420, 640], [1200, 1600]];
const THUMBNAILS = 24;
const CHAPTERS = 6;
const BAR_HEIGHTS = [40, 110, 70, 150, 95];

const CSS = `@import "base.css";
.pixel { font-family: "Pixel Fixture", monospace; }
.boxed { background-image: url(../images/tile.png); padding: 20px; margin: 1em 0; }
.boxed p { background: #fff; text-indent: 0; }
figure { margin: 1em 0; text-align: center; }
figcaption { font-size: .85em; font-style: italic; }
.left { float: left; margin: 0 1em .5em 0; }`;

const FONT_FACE = '@font-face { font-family: "Pixel Fixture"; src: url("../fonts/pixel.ttf") format("truetype"); }';

const COVER = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" version="1.1" width="100%" height="100%" viewBox="0 0 800 1200" preserveAspectRatio="xMidYMid meet"><image width="800" height="1200" xlink:href="images/cover.png"/></svg>';

const SVG_PICTURE = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 640 360" width="100%"><image width="640" height="360" xlink:href="images/plate-8.png"/></svg>';

const bar = (height, i) => `<rect x="${40 + i * 68}" y="${200 - height}" width="44" height="${height}" fill="hsl(${i * 60} 50% 50%)"/>`;

const diagram = () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 220" width="400" height="220"><rect x="1" y="1" width="398" height="218" fill="#f4efe4" stroke="#333" stroke-width="2"/>${BAR_HEIGHTS.map(bar).join("")}</svg>`;

function pictures() {
  const plates = PLATE_SIZES.map(([width, height], i) => [`images/plate-${i + 1}.png`, picture(width, height, i + 1)]);
  const thumbnails = times(THUMBNAILS, (i) => [`images/thumb-${i + 1}.png`, picture(160 + i, 120 + i, i + 30)]);
  return Object.fromEntries([...plates, ...thumbnails]);
}

const assets = () => ({
  ...pictures(),
  "images/tile.png": picture(24, 24, 9),
  "images/diagram.svg": diagram(),
  "images/cover.png": picture(800, 1200, 5),
  "fonts/pixel.ttf": pixelFont(),
  "css/base.css": `${BASE_CSS}\n${FONT_FACE}`,
  "css/main.css": CSS,
});

const figure = (src, caption) => `<figure><img src="${src}" alt="${caption}"/><figcaption>${caption}</figcaption></figure>`;

const thumbnailWall = () => `<p class="first">${times(THUMBNAILS, (i) => `<img src="images/thumb-${i + 1}.png" alt="${i + 1}"/>`).join(" ")}</p>`;

/** What makes each chapter different, by its index. */
const SPECIALS = {
  1: (random) => [`<div class="boxed"><p>${englishText(random, 3, 4)}</p></div>`],
  2: () => ['<figure><img src="images/plate-1.png" srcset="images/plate-1.png 1x, images/plate-8.png 2x" alt="Two densities"/></figure>'],
  3: () => [figure("images/diagram.svg", "A diagram"), SVG_PICTURE],
  4: () => [thumbnailWall()],
};

const closingPlate = (index) => (index < 4 ? index + 7 : index);

const writeChapter = (index, random) => page(`Plates ${index + 1}`, [
  `<h1 class="pixel">PLATE ${index + 1}</h1>`,
  prose(random, { paragraphs: 3 }),
  figure(`images/plate-${index + 1}.png`, `Plate ${index + 1}`),
  prose(random, { paragraphs: 4 }),
  ...(SPECIALS[index]?.(random) ?? []),
  `<p><img class="left" src="images/plate-5.png" alt=""/>${englishText(random, 4, 6)}</p>`,
  figure(`images/plate-${closingPlate(index)}.png`, `Closing plate ${index + 1}`),
  prose(random, { paragraphs: 5 }),
].join("\n"));

export function illustrated() {
  const random = createRandom(23);
  const chapters = times(CHAPTERS, (i) => ({ href: `plates-${i + 1}.xhtml`, body: writeChapter(i, random) }));
  return assemble({
    id: "illustrated",
    title: "An Album of Plates",
    files: assets(),
    cover: "images/cover.png",
    chapters: [{ href: "cover.xhtml", body: page("Cover", COVER, { css: [] }), itemProperties: "svg" }, ...chapters],
    toc: chapters.map(({ href }, i) => ({ href, label: `Plates ${i + 1}` })),
  });
}
