import { assemble } from "./assemble.mjs";
import { BASE_CSS, englishText as text, page, times } from "./markup.mjs";
import { createRandom } from "./random.mjs";
import { adjective, noun } from "./sentences.mjs";

const LONG_ADDRESS = "https://example.org/a/very/long/address/without/any/break/opportunity/that/a/browser/would/take/by/itself/index.html?with=parameters&amp;and=more&amp;session=0123456789abcdef0123456789abcdef";
const NOTES = 12;

const CSS = `${BASE_CSS}
p { text-align: justify; hyphens: auto; }
table { border-collapse: collapse; margin: 1em 0; }
td, th { border: 1px solid #888; padding: .3em .5em; font-size: .9em; }
pre { font-size: .8em; background: #f3f3f3; padding: .6em; }
aside { font-size: .85em; border-top: 1px solid #999; margin-top: 1em; }
.drop::first-letter { float: left; font-size: 3.2em; line-height: .8; padding-right: .08em; }
.side { float: right; width: 38%; margin: 0 0 .6em 1em; padding: .5em; border: 1px solid #aaa; font-size: .85em; }
.narrow { width: 9em; margin: 1em auto; border: 1px solid #ccc; }
.break { break-before: page; page-break-before: always; }
.keep { break-inside: avoid; page-break-inside: avoid; border: 1px dashed #777; padding: .5em; }`;

const cells = (tag, count, content) => times(count, (i) => `<${tag}>${content(i)}</${tag}>`).join("");

function table(random, columns, rows) {
  const head = cells("th", columns, (i) => `${noun(random)} ${i + 1}`);
  const body = times(rows, () => `<tr>${cells("td", columns, () => `${adjective(random)} ${noun(random)}`)}</tr>`).join("\n");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

const tables = (random) => `<h1>Tables</h1><p>${text(random, 3, 5)}</p>${table(random, 3, 6)}<p>${text(random, 3, 5)}</p>${table(random, 3, 45)}<p>${text(random, 2, 3)}</p>`;

function codeLine(random, i) {
  const comment = i % 7 === 0 ? "  # a comment that goes on well past the right margin of a phone screen" : "";
  return `${"  ".repeat(i % 4)}step_${i} = combine(${noun(random)}, ${noun(random)}, depth=${i})${comment}`;
}

const code = (random) => `<h1>Code and addresses</h1><p>${text(random, 2, 4)}</p><pre>${times(30, (i) => codeLine(random, i)).join("\n")}</pre><p>${text(random, 2, 3)} See <a href="${LONG_ADDRESS}">${LONG_ADDRESS}</a> for more. ${text(random, 2, 3)}</p>`;

const notedParagraph = (random, number) => `<p>${text(random, 3, 5)}<sup><a epub:type="noteref" id="ref${number}" href="#note${number}">${number}</a></sup> ${text(random, 2, 3)}</p>`;

const footnote = (random, number) => `<aside epub:type="footnote" id="note${number}"><p><a href="#ref${number}">${number}.</a> ${text(random, 1, 2)}</p></aside>`;

const notes = (random) => `<h1>Notes</h1>${times(NOTES, (i) => notedParagraph(random, i + 1)).join("\n")}${times(NOTES, (i) => footnote(random, i + 1)).join("\n")}`;

const floats = (random) => `<h1>Floats</h1><p class="drop">${text(random, 4, 6)}</p>${times(8, () => `<div class="side">${text(random, 2, 3)}</div><p>${text(random, 5, 8)}</p><p>${text(random, 3, 5)}</p>`).join("\n")}`;

const headedParagraph = (random, i) => `<h2 id="h${i + 1}">${i + 1}. ${adjective(random)} ${noun(random)}</h2><p>${text(random, 1 + (i % 5), 3 + (i % 5))}</p>`;

const headings = (random) => `<h1>Headings</h1>${times(24, (i) => headedParagraph(random, i)).join("\n")}<h2 class="break" id="broken">After a forced break</h2><p>${text(random, 3, 4)}</p><div class="keep"><p>${text(random, 4, 5)}</p><p>${text(random, 4, 5)}</p></div>`;

const nestedItem = (random) => `<li>${text(random, 1, 2)}<ol><li>${text(random, 1, 1)}</li><li>${text(random, 1, 1)}</li></ol></li>`;

const definition = (random) => `<dt>${noun(random)}</dt><dd>${text(random, 1, 2)}</dd>`;

const narrow = (random) => `<h1>Narrow</h1><div class="narrow"><p>${text(random, 6, 8)}</p></div><ul>${times(6, () => nestedItem(random)).join("")}</ul><dl>${times(5, () => definition(random)).join("")}</dl><hr/><p>Donau&#xAD;dampf&#xAD;schiff&#xAD;fahrts&#xAD;gesell&#xAD;schaft ${text(random, 3, 4)}</p>`;

export function typography() {
  const random = createRandom(37);
  const chapters = Object.entries({ tables, code, notes, floats, headings, narrow }).map(([name, write]) => ({ name, href: `${name}.xhtml`, body: page(name, write(random)) }));
  return assemble({ id: "typography", title: "Hard Typography", files: { "css/main.css": CSS }, chapters, toc: chapters.map(({ href, name }) => ({ href, label: name })) });
}
