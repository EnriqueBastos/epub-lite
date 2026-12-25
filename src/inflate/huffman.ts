const MAX_CODE_LENGTH = 15;

/** By the next bits, as many as its size needs: `symbol << 4 | code length`, or 0 for a code that does not exist. */
export type Decoder = Uint16Array;

export function fail(): never {
  throw new Error("Invalid compressed data");
}

function countLengths(lengths: Uint8Array): Uint16Array {
  const counts = new Uint16Array(MAX_CODE_LENGTH + 1);
  for (const length of lengths) counts[length]++;
  return counts;
}

function longest(counts: Uint16Array): number {
  let length = MAX_CODE_LENGTH;
  while (length > 1 && !counts[length]) length--;
  return length;
}

/** The first code of each length. Fails if there are more codes than fit in their lengths. */
function firstCodes(counts: Uint16Array): Uint16Array {
  const first = new Uint16Array(MAX_CODE_LENGTH + 2);
  for (let length = 1; length <= MAX_CODE_LENGTH; length++) {
    const end = first[length] + counts[length];
    if (end > 1 << length) fail();
    first[length + 1] = end << 1;
  }
  return first;
}

function reverseBits(code: number, length: number): number {
  let reversed = 0;
  for (let i = 0; i < length; i++) reversed |= ((code >> i) & 1) << (length - 1 - i);
  return reversed;
}

/** Decoder for the canonical Huffman code in which the code of each symbol has the given length. */
export function buildDecoder(lengths: Uint8Array): Decoder {
  const counts = countLengths(lengths);
  const nextCode = firstCodes(counts);
  const decoder = new Uint16Array(1 << longest(counts));
  lengths.forEach((length, symbol) => {
    if (!length) return;
    const code = reverseBits(nextCode[length]++, length);
    for (let index = code; index < decoder.length; index += 1 << length) decoder[index] = (symbol << 4) | length;
  });
  return decoder;
}
