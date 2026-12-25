import { fail, type Decoder } from "./huffman";

const MAX_CODE_LENGTH = 15;

/** Reads a DEFLATE stream, whose bits start at the low end of each byte. Past its end it reads zeros. */
export class BitReader {
  private position = 0;
  private held = 0;
  private heldCount = 0;

  constructor(private source: Uint8Array) {}

  bits(count: number): number {
    this.hold(count);
    const value = this.held & ((1 << count) - 1);
    this.drop(count);
    return value;
  }

  symbol(decoder: Decoder): number {
    this.hold(MAX_CODE_LENGTH);
    const entry = decoder[this.held & (decoder.length - 1)] || fail();
    this.drop(entry & 15);
    return entry >> 4;
  }

  /** Whole bytes, from the next one that has not been started. */
  bytes(count: number): Uint8Array {
    const start = this.nextByte();
    this.position = start + count;
    this.held = this.heldCount = 0;
    return this.isPastEnd() ? fail() : this.source.subarray(start, this.position);
  }

  isPastEnd(): boolean {
    return this.nextByte() > this.source.length;
  }

  private nextByte(): number {
    return this.position - (this.heldCount >> 3);
  }

  /** Reads two bytes if fewer than `count` bits are held, which is at most 16. */
  private hold(count: number): void {
    if (this.heldCount >= count) return;
    this.held |= (this.source[this.position] | (this.source[this.position + 1] << 8)) << this.heldCount;
    this.position += 2;
    this.heldCount += 16;
  }

  private drop(count: number): void {
    this.held >>= count;
    this.heldCount -= count;
  }
}
