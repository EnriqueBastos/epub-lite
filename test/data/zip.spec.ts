import { constants, deflateRawSync } from "node:zlib";
import { expect, pack, PNG, test } from "./page";

declare const E: any, outcome: any;

const LONG = "The quick brown fox jumps over the lazy dog. ".repeat(3000);
const FILES = { mimetype: "application/epub+zip", "OEBPS/long.txt": LONG, "OEBPS/short.txt": "short", "OEBPS/empty.txt": "", "OEBPS/dot.png": PNG };

const readAll = ({ data, names }: { data: string; names: string[] }) =>
  (async () => {
    const archive = new E.Archive();
    await archive.open(data);
    return Promise.all(names.map((name) => archive.getText("/" + name)));
  })();

const names = ["OEBPS/long.txt", "OEBPS/short.txt", "OEBPS/empty.txt"];
const texts = [LONG, "short", ""];

test("reads stored and deflated entries, with sizes before or after the data", async ({ page }) => {
  expect(await page.evaluate(readAll, { data: pack(FILES), names })).toEqual(texts);
  expect(await page.evaluate(readAll, { data: pack(FILES, { descriptors: true }), names })).toEqual(texts);
});

test("finds the directory with bytes before, after and in the comment", async ({ page }) => {
  const plain = Buffer.from(pack(FILES), "base64");
  const variants = {
    comment: Buffer.from(pack(FILES, { comment: "PK\x05\x06 not the end ".repeat(20) }), "base64"),
    prefixed: Buffer.concat([Buffer.from("#!/bin/sh\n".repeat(50)), plain]),
    trailing: Buffer.concat([plain, Buffer.alloc(200_000)]),
    both: Buffer.concat([Buffer.alloc(7), plain, Buffer.from("\r\n")]),
  };
  for (const [name, data] of Object.entries(variants)) {
    expect(await page.evaluate(readAll, { data: data.toString("base64"), names }), name).toEqual(texts);
  }
});

test("reads ZIP64 directories, also with bytes before", async ({ page }) => {
  const plain = Buffer.from(pack(FILES), "base64");
  const end = plain.length - 22;
  const count = plain.readUInt16LE(end + 10);
  const size = plain.readUInt32LE(end + 12);
  const offset = plain.readUInt32LE(end + 16);

  // Moves the sizes and the offset of the first entry to an extra field
  const directory = plain.subarray(offset, offset + size);
  const nameEnd = 46 + directory.readUInt16LE(28);
  const extra = Buffer.alloc(28);
  extra.writeUInt16LE(1, 0);
  extra.writeUInt16LE(24, 2);
  extra.writeBigUInt64LE(BigInt(directory.readUInt32LE(24)), 4);
  extra.writeBigUInt64LE(BigInt(directory.readUInt32LE(20)), 12);
  extra.writeBigUInt64LE(BigInt(directory.readUInt32LE(42)), 20);
  const first = Buffer.from(directory.subarray(0, nameEnd));
  for (const at of [20, 24, 42]) first.writeUInt32LE(0xffffffff, at);
  first.writeUInt16LE(28, 30);
  const directory64 = Buffer.concat([first, extra, directory.subarray(nameEnd)]);

  const end64 = Buffer.alloc(56);
  end64.writeUInt32LE(0x06064b50, 0);
  end64.writeBigUInt64LE(44n, 4);
  end64.writeBigUInt64LE(BigInt(count), 24);
  end64.writeBigUInt64LE(BigInt(count), 32);
  end64.writeBigUInt64LE(BigInt(directory64.length), 40);
  end64.writeBigUInt64LE(BigInt(offset), 48);
  const locator = Buffer.alloc(20);
  locator.writeUInt32LE(0x07064b50, 0);
  locator.writeBigUInt64LE(BigInt(offset + directory64.length), 8);
  locator.writeUInt32LE(1, 16);
  const last = Buffer.from(plain.subarray(end));
  last.fill(0xff, 8, 20);
  const data = Buffer.concat([plain.subarray(0, offset), directory64, end64, locator, last]);

  const all = ["mimetype", ...names];
  const expected = ["application/epub+zip", ...texts];
  expect(await page.evaluate(readAll, { data: data.toString("base64"), names: all })).toEqual(expected);
  const prefixed = Buffer.concat([Buffer.alloc(100, 65), data]);
  expect(await page.evaluate(readAll, { data: prefixed.toString("base64"), names: all })).toEqual(expected);
});

test("takes every kind of input", async ({ page }) => {
  const results = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const padded = new Uint8Array(bytes.length + 20);
    padded.set(bytes, 10);
    const frame = document.body.appendChild(document.createElement("iframe"));
    const foreign = new (frame.contentWindow as any).Uint8Array(bytes);
    const inputs: Record<string, unknown> = {
      base64,
      "data url": `data:application/epub+zip;base64,${base64}`,
      "binary string": atob(base64),
      "ArrayBuffer": bytes.buffer,
      "view of a larger buffer": padded.subarray(10, 10 + bytes.length),
      Blob: new Blob([bytes]),
      File: new File([bytes], "book.epub"),
      "ArrayBuffer of another window": foreign.buffer,
      "Blob of another window": new (frame.contentWindow as any).Blob([bytes]),
      promise: Promise.resolve(bytes),
    };
    const out: Record<string, unknown> = {};
    for (const [name, input] of Object.entries(inputs)) {
      const archive = new E.Archive();
      await archive.open(input, typeof input === "string");
      const blob = await archive.getBlob("/OEBPS/dot.png");
      out[name] = [(await archive.getText("/OEBPS/long.txt")).length, blob.type, blob.size];
    }
    out.nothing = await outcome(new E.Archive().open(undefined));
    return out;
  }, pack(FILES));
  const { nothing, ...rest } = results;
  for (const [name, result] of Object.entries(rest)) expect(result, name).toEqual([LONG.length, "image/png", PNG.length]);
  expect((nothing as any).error).toContain("expected an ArrayBuffer");
});

test("a Blob is read by slices", async ({ page }) => {
  const [opened, all] = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const blob = new Blob([bytes]);
    let read = 0;
    const slice = blob.slice.bind(blob);
    blob.slice = (start = 0, end = blob.size, type) => {
      const piece = slice(start, end, type);
      const arrayBuffer = piece.arrayBuffer.bind(piece);
      piece.arrayBuffer = () => ((read += piece.size), arrayBuffer());
      return piece;
    };
    const archive = new E.Archive();
    await archive.open(blob);
    await archive.getBlob("/big.png");
    return [read, bytes.length];
  }, pack({ "big.png": Buffer.alloc(2_000_000, 1), "a.txt": "a" }));
  expect(all).toBeGreaterThan(2_000_000);
  expect(opened).toBeLessThan(70_000);
});

test("finds names however they are written", async ({ page }) => {
  const files = {
    "OEBPS/ñandú y café.xhtml": "accents",
    "OEBPS/日本語.txt": "japanese",
    "OEBPS/Cover Page.TXT": "case",
    "OEBPS/50%.txt": "percent",
    "OEBPS/a%20b.txt": "literal",
    "OEBPS/a#b.txt": "hash",
    "OEBPS\\windows.txt": "backslash",
    "./OEBPS/dot.txt": "dot",
    "OEBPS/decomposed-e\u0301.txt": "nfd",
    __proto__x: "proto",
  };
  const urls: Record<string, string> = {
    "/OEBPS/%C3%B1and%C3%BA%20y%20caf%C3%A9.xhtml": "accents",
    "/OEBPS/ñandú y café.xhtml": "accents",
    "/OEBPS/日本語.txt": "japanese",
    "/OEBPS/cover%20page.txt": "case",
    "OEBPS/Cover Page.TXT": "case",
    "/OEBPS/50%.txt": "percent",
    "/OEBPS/50%25.txt": "percent",
    "/OEBPS/a%20b.txt": "literal",
    "/OEBPS/a%23b.txt": "hash",
    "/OEBPS/windows.txt#part": "backslash",
    "/OEBPS/dot.txt?v=2": "dot",
    "/OEBPS/decomposed-%C3%A9.txt": "nfd",
  };
  const result = await page.evaluate(
    async ([data, list]) => {
      const archive = new E.Archive();
      await archive.open(data);
      const found = await Promise.all((list as string[]).map((url) => outcome(archive.getText(url))));
      return [found, await outcome(archive.getText("/constructor")), await outcome(archive.getBlob("/none.png")), await outcome(archive.createUrl("/none.png"))];
    },
    [pack(files), Object.keys(urls)] as const,
  );
  expect(result[0].map((r: any) => r.value ?? r.error)).toEqual(Object.values(urls));
  for (const missing of result.slice(1)) expect(missing.error).toContain("File not found in the epub");
});

test("damaged and hostile files give errors, quickly", async ({ page }) => {
  const good = Buffer.from(pack(FILES), "base64");
  const patched = (change: (bytes: Buffer, central: number) => void) => {
    const bytes = Buffer.from(good);
    // Entry of the directory, the second time the name appears
    change(bytes, bytes.lastIndexOf("OEBPS/long.txt") - 46);
    return bytes;
  };
  const cases: Record<string, [Buffer, RegExp]> = {
    empty: [Buffer.alloc(0), /not a ZIP/],
    "an html page": [Buffer.from("<!DOCTYPE html><title>404</title>".repeat(100)), /not a ZIP/],
    "half a download": [good.subarray(0, good.length >> 1), /not a ZIP/],
    "many false ends": [Buffer.from("PK\x05\x06".repeat(200_000)), /not a ZIP/],
    encrypted: [patched((b, c) => b.writeUInt16LE(1, c + 8)), /encrypted/],
    "unknown method": [patched((b, c) => b.writeUInt16LE(12, c + 10)), /compression method \(12\)/],
    "a claim of 4 GB": [patched((b, c) => b.writeUInt32LE(0xfffffffe, c + 24)), /impossible size/],
    "smaller than it is": [patched((b, c) => b.writeUInt32LE(5000, c + 24)), /damaged/],
    "larger than it is": [patched((b, c) => b.writeUInt32LE(LONG.length + 1, c + 24)), /damaged/],
    "wrong offset": [patched((b, c) => b.writeUInt32LE(5, c + 42)), /not where it should be/],
    "offset past the end": [patched((b, c) => b.writeUInt32LE(0xfffffff0, c + 42)), /not where it should be/],
    "data past the end": [patched((b, c) => b.writeUInt32LE(0xfffffff0, c + 20)), /cut/],
  };
  for (const [name, [bytes, message]] of Object.entries(cases)) {
    const result = await page.evaluate(
      (data) => outcome((async () => { const a = new E.Archive(); await a.open(data); return a.getText("/OEBPS/long.txt"); })()),
      bytes.toString("base64"),
    );
    expect(result.error, name).toMatch(message);
  }
});

test("random damage never hangs nor gives something that is not an Error", async ({ page }) => {
  test.slow();
  const bad = await page.evaluate(async ([data, names]) => {
    const good = Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0));
    let seed = 7;
    const random = (n: number) => (seed = (Math.imul(seed, 1103515245) + 12345) >>> 1) % n;
    const bad: string[] = [];
    for (let round = 0; round < 1500; round++) {
      const bytes = good.slice(0, random(5) ? good.length : random(good.length));
      for (let i = random(6); i >= 0; i--) bytes[random(3) ? random(bytes.length) : Math.max(0, bytes.length - 1 - random(400))] = random(256);
      const archive = new E.Archive();
      const opened = await outcome(archive.open(round % 2 ? bytes : new Blob([bytes])));
      const results = [opened, ...(opened.error ? [] : await Promise.all((names as string[]).map((name) => outcome(archive.getText(name)))))];
      for (const { error } of results) if (/never|not an Error|undefined|null|Cannot read/.test(error ?? "")) bad.push(`${round}: ${error}`);
    }
    return bad;
  }, [pack({ "a.txt": LONG.slice(0, 9000) + Math.PI, "b.txt": "small ".repeat(50), "c.txt": "c" }), ["a.txt", "b.txt", "c.txt"]] as const);
  expect(bad).toEqual([]);
});

test("both decompressors give what was compressed, whatever the kind of block", async ({ page }) => {
  let state = 1;
  const noise = Buffer.from(Array.from({ length: 70_000 }, () => (state = (Math.imul(state, 48271) >>> 0) % 2147483647) & 255));
  const inputs = { text: Buffer.from(LONG), noise, zeros: Buffer.alloc(100_000), one: Buffer.from("x"), none: Buffer.alloc(0), mixed: Buffer.concat([noise.subarray(0, 5000), Buffer.from(LONG), noise]) };
  const options = [{}, { level: 0 }, { level: 1 }, { level: 9, memLevel: 1 }, { strategy: constants.Z_FIXED }, { strategy: constants.Z_HUFFMAN_ONLY }, { strategy: constants.Z_RLE }];
  const cases = Object.entries(inputs).flatMap(([name, data]) =>
    options.map((option) => ({ name: `${name} ${JSON.stringify(option)}`, packed: deflateRawSync(data, option).toString("base64"), data: data.toString("base64") })),
  );
  const wrong = await page.evaluate(async (cases) => {
    const bytes = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    const wrong: string[] = [];
    for (const { name, packed, data } of cases) {
      const expected = bytes(data);
      for (const method of ["inflateSync", "inflateNative"]) {
        const result = await E[method](bytes(packed), expected.length);
        if (result.length !== expected.length || result.some((byte: number, i: number) => byte !== expected[i])) wrong.push(`${method} ${name}`);
      }
      const cut = await outcome((async () => E.inflateSync(bytes(packed).slice(0, -1), expected.length))());
      if (!cut.error) wrong.push(`cut ${name}`);
    }
    return wrong;
  }, cases);
  expect(wrong).toEqual([]);
});

test("without DecompressionStream", async ({ page }) => {
  await page.evaluate(() => { (globalThis as any).DecompressionStream = undefined; });
  expect(await page.evaluate(readAll, { data: pack(FILES), names })).toEqual(texts);
});

test("object URLs are shared, revoked and made again", async ({ page }) => {
  const result = await page.evaluate(async (data) => {
    const live = (globalThis as any).live;
    const archive = new E.Archive();
    await archive.open(data);
    const [a, b] = await Promise.all([archive.createUrl("/OEBPS/dot.png"), archive.createUrl("/OEBPS/dot.png")]);
    const base64 = await archive.createUrl("/OEBPS/dot.png", { base64: true });
    archive.revokeUrl("/OEBPS/dot.png");
    await Promise.resolve();
    const afterRevoke = live.size;
    const c = await archive.createUrl("/OEBPS/dot.png");
    const pending = archive.createUrl("/OEBPS/long.txt");
    archive.destroy();
    await outcome(pending);
    await new Promise((resolve) => setTimeout(resolve, 20));
    const late = new E.Archive();
    const opening = late.open(data);
    late.destroy();
    await opening;
    return { same: a === b, base64: base64.slice(0, 22), afterRevoke, fresh: c !== a, left: live.size, closed: await outcome(archive.getText("/mimetype")), late: await outcome(late.getText("/mimetype")) };
  }, pack(FILES));
  expect(result).toEqual({
    same: true, base64: "data:image/png;base64,", afterRevoke: 0, fresh: true, left: 0,
    closed: { error: "The archive is not open" }, late: { error: "The archive is not open" },
  });
});
