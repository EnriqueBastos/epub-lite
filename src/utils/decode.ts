const UTF8 = "utf-8";
const DECLARATION_LENGTH = 1024;
const DECLARATION =
  /^\s*<\?xml[^>]*?\sencoding\s*=\s*["']([^"']+)|^@charset "([^"]+)"|<meta\s[^>]*?charset\s*=\s*["']?([\w.:-]+)/i;

/** UTF-16 is recognised by its first two bytes: a byte order mark, or a "<" with a zero next to it. */
const UTF16_STARTS = new Map([
  [0xfeff, "utf-16be"],
  [0x003c, "utf-16be"],
  [0xfffe, "utf-16le"],
  [0x3c00, "utf-16le"],
]);

const utf16Of = ([first, second]: Uint8Array): string | undefined => UTF16_STARTS.get((first << 8) | second);

function declaredEncoding(bytes: Uint8Array): string | undefined {
  const head = String.fromCharCode(...bytes.subarray(0, DECLARATION_LENGTH));
  const label = DECLARATION.exec(head)?.slice(1).find(Boolean);
  // It was readable as ASCII, so it cannot be UTF-16 whatever it says
  return label && !/^utf-?16/i.test(label) ? label : undefined;
}

function decodeAs(encoding: string, bytes: Uint8Array): string {
  try {
    return new TextDecoder(encoding).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes);
  }
}

/** What the bytes are weighs more than what they say: UTF-8 with the declaration of the file it was converted from is common. */
export function decodeText(bytes: Uint8Array, fallback = UTF8): string {
  const utf16 = utf16Of(bytes);
  if (utf16) return decodeAs(utf16, bytes);
  try {
    return new TextDecoder(UTF8, { fatal: true }).decode(bytes);
  } catch {
    return decodeAs(declaredEncoding(bytes) ?? fallback, bytes);
  }
}
