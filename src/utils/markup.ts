const XHTML = "application/xhtml+xml";
const XML_TYPES = new Map([
  ["xml", "text/xml"],
  ["opf", "text/xml"],
  ["ncx", "text/xml"],
  ["xhtml", XHTML],
  ["xht", XHTML],
  ["svg", "image/svg+xml"],
]);

const VOID_TAG = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;
const ANY_TAG = "[a-z][\\w:.-]*";
/** Read as HTML, one of these without an end tag swallows the rest of the chapter. */
const RAW_TEXT_TAGS = "title|script|style|textarea|iframe";

const CONTROL_CHARACTERS = /[\0-\x08\x0b\x0c\x0e-\x1f]/g;
const NOT_XML_ENTITY = /&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[\da-f]+);)(?:([a-z]\w*);)?/gi;

const parse = (markup: string, type: string): Document => new DOMParser().parseFromString(markup, type as DOMParserSupportedType);

const isBroken = (doc: Document): boolean => doc.getElementsByTagName("parsererror").length > 0;

/** Turns `<a id="x"/>` into `<a id="x"></a>`, which is how HTML has to be told. */
function closeEmptyTags(markup: string, names = ANY_TAG): string {
  const tag = new RegExp(`<(${names})((?:\\s+[^\\s"'<>/=]+(?:\\s*=\\s*(?:"[^"<]*"|'[^'<]*'))?)*)\\s*/>`, "gi");
  return markup.replace(tag, (all, name, attributes) => (VOID_TAG.test(name) ? all : `<${name}${attributes}></${name}>`));
}

/** The character of an HTML entity, or its name as text if HTML does not know it either. */
function entityText(name: string): string {
  const text = parse(`&${name};`, "text/html").body.textContent!;
  return text.startsWith("&") ? `&amp;${name};` : text;
}

/** What stops most of the malformed books: a bare "&", HTML entities that XML does not know and control characters. */
function repairXml(markup: string): string {
  const known = new Map<string, string>();
  return markup
    .trimStart()
    .replace(CONTROL_CHARACTERS, "")
    .replace(NOT_XML_ENTITY, (_, name?: string) => {
      if (!name) return "&amp;";
      if (!known.has(name)) known.set(name, entityText(name));
      return known.get(name)!;
    });
}

/** Markup that is not well-formed is repaired or, for chapters, read as HTML, so there is always something to show. */
function parseXml(markup: string, type: string): Document {
  const doc = parse(markup, type);
  if (!isBroken(doc)) return doc;
  const repaired = parse(repairXml(markup), type);
  if (!isBroken(repaired)) return repaired;
  return type === XHTML ? parse(closeEmptyTags(markup), "text/html") : doc;
}

/** Turns the text of a file into what `type` asks for: a document, an object for "json", or the text itself. */
export function parseText(text: string, type = ""): any {
  const kind = type.toLowerCase();
  if (kind === "json") return JSON.parse(text);
  if (kind === "html" || kind === "htm") return parse(closeEmptyTags(text, RAW_TEXT_TAGS), "text/html");
  const xmlType = XML_TYPES.get(kind);
  return xmlType ? parseXml(text, xmlType) : text;
}
