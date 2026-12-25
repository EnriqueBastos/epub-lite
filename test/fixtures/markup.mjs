import { adjective, english, noun } from "./sentences.mjs";

export const XHTML_DOCTYPE = "<!DOCTYPE html>";

export const BASE_CSS = `body { margin: 5% ; line-height: 1.45; }
h1 { font-size: 1.7em; text-align: center; margin: 2em 0 1.2em; line-height: 1.2; }
h2 { font-size: 1.25em; margin: 1.6em 0 .6em; break-after: avoid; }
p { margin: 0; text-indent: 1.3em; }
p.first { text-indent: 0; }
blockquote { margin: 1em 2em; font-style: italic; }`;

export const times = (count, make) => Array.from({ length: count }, (_, i) => make(i));

export const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

export const paragraph = (random, sentence, { min, max, join = " " }) => times(random.int(min, max), () => sentence(random)).join(join);

export const englishText = (random, min, max) => escape(paragraph(random, english, { min, max }));

const stylesheetLink = (href) => `<link rel="stylesheet" type="text/css" href="${href}"/>`;

export const page = (title, body, { css = ["css/main.css"], head = "", lang = "en", attributes = "", doctype = XHTML_DOCTYPE } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
${doctype}
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}"${attributes}>
<head>
<title>${escape(title)}</title>
${css.map(stylesheetLink).join("\n")}${head}
</head>
<body>
${body}
</body>
</html>`;

const sectionTitle = (random) => `${adjective(random).replace(/^./, (letter) => letter.toUpperCase())} ${noun(random)}`;

function emphasized(random) {
  let text = englishText(random, 2, 7);
  if (random.chance(0.2)) text = text.replace(/ (\w{5,}) (\w+) /, " <em>$1 $2</em> ");
  if (random.chance(0.1)) text = text.replace(/ (\w{6,})/, " <strong>$1</strong>");
  return text;
}

const PARAGRAPHS_PER_PAGE_MARK = 6;

/** Paragraphs of a novel, under `sections` subheadings; `pageMark` makes the marker of each page of the printed book. */
export function prose(random, { paragraphs, sections = 0, pageMark = () => "" }) {
  const sectionLength = sections ? Math.floor(paragraphs / (sections + 1)) : Infinity;
  return times(paragraphs, (i) => {
    const isSectionStart = i % sectionLength === 0;
    const section = i / sectionLength;
    const heading = isSectionStart && section >= 1 && section <= sections ? `<h2 id="s${section}">${sectionTitle(random)}</h2>\n` : "";
    const text = emphasized(random);
    const marked = i % PARAGRAPHS_PER_PAGE_MARK === PARAGRAPHS_PER_PAGE_MARK - 1 ? pageMark() + text : text;
    if (random.chance(0.06)) return `${heading}<blockquote><p>${marked}</p></blockquote>`;
    return `${heading}<p${isSectionStart ? ' class="first"' : ""}>${marked}</p>`;
  }).join("\n");
}
