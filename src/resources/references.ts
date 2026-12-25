/** A promise of the new text, or undefined if it stays as it is. */
type Replacement = Promise<string> | undefined;

/** Gives the replacement for a reference to a file. `linkedBy` is the tag of those that may only lead somewhere. */
export type Replace = (reference: string, linkedBy?: string) => Replacement;

// These read the whole chapter, so none may look at the same text twice: every part stops at the next "<" or quote
const TAGS =
  /<!--[\s\S]*?(?:-->|$)|<!\[CDATA\[[\s\S]*?(?:\]\]>|$)|(<(?:\w+:)?style(?:\s(?:[^<>]*[^<>/])?)?>)([\s\S]*?)(?=<\/|$)|<([a-z][\w:.-]*)(\s[^"'<>]*(?:(?:"[^"<]*"|'[^'<]*')[^"'<>]*)*)>/gi;
const ATTRIBUTES = /(\s(?:[\w.-]+:)?([\w.-]+)\s*=\s*)(?:"([^"]*)"|'([^']*)')/g;
const CSS_REFERENCES =
  /\/\*[\s\S]*?(?:\*\/|$)|(@import\s+)(?:"([^"\n]*)"|'([^'\n]*)')|url\(\s*(?:"([^"\n]*)"|'([^'\n]*)'|((?:[^\s"'()\\]|\\.)[^\s"'()\\]*(?:\\.[^\s"'()\\]*)*))\s*\)|"[^"\\\n]*(?:\\[^][^"\\\n]*)*"?|'[^'\\\n]*(?:\\[^][^'\\\n]*)*'?/gi;
const SRCSET_CANDIDATES = /([^\s,]\S*[^\s,]|[^\s,])(\s[^,]*)?(?:,|$)/g;

const REFERRING_ATTRIBUTES = /(?:src|href|poster|data|srcset|style)\s*=/i;
const SINGLE_REFERENCE = /^(src|href|poster|data)$/;
/** The cover that some books give as the icon of every chapter: nobody sees it. */
const ICON = /\srel\s*=\s*["'][^"']*icon/i;

/** Files inside files inside files can grow without limit. */
const MAX_LENGTH = 2 ** 26;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const ENTITY = /&(?:(amp|lt|gt|quot|apos)|#(x[\da-f]{1,6}|\d{1,7}));/gi;
const LAST_CODE_POINT = 0x10ffff;

const decodeEntities = (text: string): string =>
  text.replace(ENTITY, (entity: string, name?: string, digits?: string) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = parseInt(digits!.replace(/^x/i, "0x"));
    return code <= LAST_CODE_POINT ? String.fromCodePoint(code) : entity;
  });

const encodeEntities = (text: string): string => text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

function join(parts: string[]): string {
  if (parts.reduce((length, part) => length + part.length, 0) > MAX_LENGTH) throw new Error("Too much content");
  return parts.join("");
}

/** String.replace with replacements that may take a while. All of them are asked for before it returns. */
function replaceMatches(text: string, pattern: RegExp, replacer: (match: RegExpMatchArray) => Replacement): Replacement {
  const parts: (string | Promise<string>)[] = [];
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    const replacement = replacer(match);
    if (!replacement) continue;
    parts.push(text.slice(last, match.index), replacement);
    last = match.index! + match[0].length;
  }
  return last ? Promise.all([...parts, text.slice(last)]).then(join) : undefined;
}

export function replaceInCss(css: string, replace: Replace): Replacement {
  return replaceMatches(css, CSS_REFERENCES, ([, start = "", ...references]) => {
    const reference = references.find(Boolean)?.replace(/\\(.)/g, "$1");
    if (!reference) return undefined;
    return replace(reference)?.then((url) => `${start}url("${url.replace(/"/g, "%22")}")`);
  });
}

function replaceInSrcset(srcset: string, replace: Replace): Replacement {
  return replaceMatches(srcset, SRCSET_CANDIDATES, ([candidate, reference]) =>
    replace(reference)?.then((url) => url + candidate.slice(reference.length)),
  );
}

function replaceInValue(tag: string, attribute: string, value: string, replace: Replace): Replacement {
  if (attribute === "style") return replaceInCss(value, replace);
  if (attribute === "srcset") return replaceInSrcset(value, replace);
  return SINGLE_REFERENCE.test(attribute) ? replace(value, attribute === "href" ? tag : undefined) : undefined;
}

function replaceInAttributes(tag: string, attributes: string, replace: Replace): Replacement {
  return replaceMatches(attributes, ATTRIBUTES, ([, start, name, double, single]) =>
    replaceInValue(tag, name.toLowerCase(), decodeEntities(double ?? single), replace)?.then((value) => `${start}"${encodeEntities(value)}"`),
  );
}

/** Same as `replaceInCss`, for the text of a `<style>`. */
const replaceInStyle = (css: string, replace: Replace): Replacement =>
  replaceInCss(css, (reference) => replace(decodeEntities(reference))?.then(encodeEntities));

const mayRefer = (tag: string, attributes?: string): boolean =>
  !!attributes && tag !== "base" && REFERRING_ATTRIBUTES.test(attributes) && !ICON.test(attributes);

export function replaceInMarkup(markup: string, replace: Replace): Replacement {
  return replaceMatches(markup, TAGS, ([, style, css, tag, attributes]) => {
    if (style) return replaceInStyle(css, replace)?.then((text) => style + text);
    if (!mayRefer(tag, attributes)) return undefined;
    return replaceInAttributes(tag, attributes, replace)?.then((text) => `<${tag}${text}>`);
  });
}
