import { expect, manifest, pack, PNG, test, type Files } from "./page";

declare const E: any, open: any, live: Set<string>, outcome: any;

const FILES: Files = {
  "OEBPS/text/ch1.xhtml": "",
  "OEBPS/text/ch2.xhtml": "",
  "OEBPS/images/a.png": PNG,
  "OEBPS/images/a.png.png": PNG,
  "OEBPS/images/with space & ñ (1).png": PNG,
  "OEBPS/images/unused.png": PNG,
  "OEBPS/fonts/f.woff": "font",
  "OEBPS/css/main.css": `@import "base.css" screen; /* url(../images/unused.png) */
    p { background: url(../images/a.png) } q { background: url( '../images/with space & ñ (1).png' ) }
    i::before { content: "url(../images/unused.png)" } b { background: url(missing.png), url(data:image/png;base64,AAAA) }`,
  "OEBPS/css/base.css": "@import url(main.css); @font-face { font-family: f; src: url('../fonts/f.woff?#iefix') } p { color: rgb(1, 2, 3) }",
  "OEBPS/images/draw.svg": `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="20" height="20"><image xlink:href="a.png" width="20" height="20"/><symbol id="s"><rect width="9" height="9"/></symbol></svg>`,
};
const PACKED = pack(FILES);
const MANIFEST = manifest(FILES);

const wrap = (body: string, head = "") =>
  `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:xlink="http://www.w3.org/1999/xlink"><head>${head}</head><body>${body}</body></html>`;

/** Substitutes `body` as chapter 1 and gives it back with blob URLs replaced by the size of what they hold. */
const substitute = ({ zip, manifest, markup, mode }: { zip: string; manifest: any; markup: string; mode?: string }) =>
  (async () => {
    const { resources } = await open(zip, manifest, mode);
    const output: string = await resources.substitute(markup, "/OEBPS/text/ch1.xhtml");
    const urls = [...new Set(output.match(/blob:[\w:/.-]+/g) ?? [])];
    const contents = await Promise.all(urls.map(async (url) => { const r = await fetch(url); return [r.headers.get("content-type"), await r.text()]; }));
    return { output: urls.reduce((text, url, i) => text.replaceAll(url, `blob${i}`), output), contents, live: live.size };
  })();

test("replaces every kind of reference, once", async ({ page }) => {
  const cases: [string, string][] = [
    ['<img src="../images/a.png" alt="x"/>', '<img src="blob0" alt="x"/>'],
    ["<img src='../images/a.png'/>", '<img src="blob0"/>'],
    ['<img src="../images/a.png.png"/><img src="../images/a.png"/>', '<img src="blob0"/><img src="blob1"/>'],
    ['<img src="../images/with%20space%20&amp;%20%C3%B1%20(1).png"/>', '<img src="blob0"/>'],
    ['<img src="../images/with space &amp; ñ (1).png"/>', '<img src="blob0"/>'],
    ['<img src="/OEBPS/images/a.png"/><img src="../../OEBPS/./images/a.png?v=1"/>', '<img src="blob0"/><img src="blob0"/>'],
    ['<img src="../Images/A.PNG"/>', '<img src="blob0"/>'],
    ['<svg><image xlink:href="../images/a.png"/><use href="../images/draw.svg#s"/></svg>', '<svg><image xlink:href="blob0"/><use href="blob1#s"/></svg>'],
    ['<video poster="../images/a.png"></video><object data="../images/a.png"></object>', '<video poster="blob0"></video><object data="blob0"></object>'],
    ['<img srcset="../images/a.png 1x, ../images/a.png.png 2x"/>', '<img srcset="blob0 1x, blob1 2x"/>'],
    ['<img srcset="../images/a.png, none.png 200w"/>', '<img srcset="blob0, none.png 200w"/>'],
    ['<p style="background: url(&quot;../images/a.png&quot;); color: red">x</p>', '<p style="background: url(&quot;blob0&quot;); color: red">x</p>'],
    ['<p style="background:url(../images/a.png)">x</p>', '<p style="background:url(&quot;blob0&quot;)">x</p>'],
    ["<style>p &gt; a { background: url('../images/with space &amp; ñ (1).png') } </style><p>x</p>", '<style>p &gt; a { background: url("blob0") } </style><p>x</p>'],
    ['<style/><img src="../images/a.png"/>', '<style/><img src="blob0"/>'],
    ['<img src="../images&#47;a&#x2E;png&#X2e;png"/>', '<img src="blob0"/>'],
    ['<a href="../images/a.png">big</a>', '<a href="blob0">big</a>'],
    ['<a href="../images/draw.svg">big</a>', '<a href="../images/draw.svg">big</a>'],
    ['<svg><svg:a xlink:href="../images/draw.svg"/></svg>', '<svg><svg:a xlink:href="../images/draw.svg"/></svg>'],
    ['<a href="../images/draw.svg"><img src="../images/draw.svg"/></a>', '<a href="../images/draw.svg"><img src="blob0"/></a>'],
  ];
  for (const [markup, expected] of cases) {
    const { output } = await page.evaluate(substitute, { zip: PACKED, manifest: MANIFEST, markup });
    expect(output).toBe(expected);
  }
});

test("leaves alone what is not a reference to a file of the book", async ({ page }) => {
  const markup = [
    '<a href="ch2.xhtml#p1">next</a> <a href="#n1">1</a> <a href="https://example.org/a.png">out</a> <a href="mailto:a@b.c">mail</a>',
    '<img src="https://example.org/images/a.png"/><img src="data:image/png;base64,AAAA"/><img src="missing.png"/><img src=""/>',
    '<p>The file ../images/a.png and &lt;img src="../images/a.png"/&gt; src="../images/a.png"</p>',
    '<!-- <img src="../images/a.png"/> --><p title="see src=\'../images/a.png\'" data-src="../images/a.png">x</p>',
    '<script><![CDATA[ if (a < b) x = \'<img src="../images/a.png"/>\' ]]></script>',
    '<img src="http://["/><img src="%"/><img src="//"/>',
  ].join("\n");
  const result = await page.evaluate(substitute, { zip: PACKED, manifest: MANIFEST, markup });
  expect(result.output).toBe(markup);
  expect(result.live).toBe(0);
  const base = '<base href="../images/a.png"/><link rel="canonical" href="ch1.xhtml"/><link rel="next" href="ch2.xhtml"/>';
  expect((await page.evaluate(substitute, { zip: PACKED, manifest: MANIFEST, markup: base })).output).toBe(base);
  const image = '<img src="../images/a.png"/>';
  expect((await page.evaluate(substitute, { zip: PACKED, manifest: MANIFEST, markup: image, mode: "none" })).output).toBe(image);
});

test("style sheets: imports, cycles, fonts, comments", async ({ page }) => {
  const markup = wrap('<p id="p">x</p>', '<link rel="stylesheet" type="text/css" href="../css/main.css"/>');
  const { output, contents, live } = await page.evaluate(substitute, { zip: PACKED, manifest: MANIFEST, markup });
  expect(output).toContain('href="blob0"');
  expect(contents[0][0]).toBe("text/css;charset=utf-8");
  const css = contents[0][1]!;
  expect(css).toMatch(/@import url\("blob:[^"]+"\) screen/);
  expect(css).toMatch(/p { background: url\("blob:[^"]+"\) } q { background: url\("blob:[^"]+"\) }/);
  expect(css).toContain("/* url(../images/unused.png) */");
  expect(css).toContain('content: "url(../images/unused.png)"');
  expect(css).toContain('url(missing.png), url(data:image/png;base64,AAAA)');
  // Two style sheets, two images and the font: not the unused one
  expect(live).toBe(5);

  const both = await page.evaluate(substitute, { zip: PACKED, manifest: MANIFEST, markup: wrap("", '<link href="../css/base.css"/><link href="../css/main.css"/>') });
  expect(both.output).toContain('<link href="blob0"/><link href="blob1"/>');
});

test("the browser loads what comes out", async ({ page }) => {
  const markup = wrap(
    '<p id="p">x</p><img src="../images/a.png"/><img src="../images/draw.svg"/><svg width="20" height="20"><image href="../images/a.png"/></svg><object data="../images/draw.svg" type="image/svg+xml"></object>',
    '<link rel="stylesheet" type="text/css" href="../css/main.css"/>',
  );
  for (const mode of ["blobUrl", "base64"]) {
    const result = await page.evaluate(async ({ zip, manifest, markup, mode }) => {
      const { resources } = await open(zip, manifest, mode);
      const frame = document.createElement("iframe");
      frame.srcdoc = await resources.substitute(markup, "/OEBPS/text/ch1.xhtml");
      await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
      const doc = frame.contentDocument!;
      // An SVG tells whether the picture inside it was painted only by its pixels
      const svg = doc.images[1];
      const canvas = document.createElement("canvas");
      const context = canvas.getContext("2d")!;
      context.drawImage(svg, 0, 0);
      return {
        images: [...doc.images].map((image) => image.naturalWidth),
        pixel: context.getImageData(10, 10, 1, 1).data[3],
        color: frame.contentWindow!.getComputedStyle(doc.getElementById("p")!).color,
      };
    }, { zip: PACKED, manifest: MANIFEST, markup, mode });
    expect(result.images, mode).toEqual([1, 20]);
    expect(result.pixel, mode).toBeGreaterThan(0);
    expect(result.color, mode).toBe("rgb(1, 2, 3)");
  }
});

test("files in another encoding, and SVG as an image of a style sheet", async ({ page }) => {
  const files: Files = {
    "OEBPS/ch.xhtml": "",
    "OEBPS/s.css": Buffer.from('@charset "iso-8859-1"; p::before { content: "ñ" }', "latin1"),
    "OEBPS/i.svg": Buffer.from('<?xml version="1.0" encoding="iso-8859-1"?><svg xmlns="http://www.w3.org/2000/svg"><text>ñ</text></svg>', "latin1"),
  };
  const result = await page.evaluate(async ({ zip, manifest }) => {
    const { resources } = await open(zip, manifest);
    const frame = document.createElement("iframe");
    frame.srcdoc = await resources.substitute('<link rel="stylesheet" href="s.css"/><p>x</p><object data="i.svg" type="image/svg+xml"></object>', "/OEBPS/ch.xhtml");
    await new Promise((resolve) => { frame.onload = resolve; document.body.append(frame); });
    const doc = frame.contentDocument!;
    return [frame.contentWindow!.getComputedStyle(doc.querySelector("p")!, "::before").content, doc.querySelector("object")!.contentDocument!.documentElement.textContent];
  }, { zip: pack(files), manifest: manifest(files) });
  expect(result).toEqual(['"ñ"', "ñ"]);
});

test("only what a chapter uses is read, and it is given back", async ({ page }) => {
  const result = await page.evaluate(async ({ zip, manifest }) => {
    const { archive, resources } = await open(zip, manifest);
    const reads: string[] = [];
    for (const name of ["getBlob", "getText"]) {
      const original = archive[name].bind(archive);
      archive[name] = (url: string, ...rest: any[]) => (reads.push(url.split("/").pop()!), original(url, ...rest));
    }
    const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
    const [one, two] = ["/OEBPS/text/ch1.xhtml", "/OEBPS/text/ch2.xhtml"];
    const steps: Record<string, unknown> = {};
    const first = await resources.substitute('<link href="../css/main.css"/><img src="../images/a.png"/>', one);
    steps.first = [[...reads].sort(), live.size];
    const second = await resources.substitute('<img src="../images/a.png"/><img src="../images/a.png.png"/>', two);
    steps.shared = [reads.length, live.size, first.includes(/blob:[^"]+/.exec(second)![0])];
    resources.release(one);
    await settle();
    steps.afterOne = live.size;
    const again = await resources.substitute('<img src="../images/a.png"/>', two);
    await settle();
    steps.again = [live.size, reads.length, second.includes(/blob:[^"]+/.exec(again)![0])];
    resources.release(two);
    resources.release(two);
    resources.release("never");
    await settle();
    steps.afterAll = live.size;
    // Released before it is ready
    const pending = resources.substitute('<link href="../css/main.css"/>', one);
    resources.release(one);
    await pending;
    await settle();
    steps.early = live.size;
    const late = resources.substitute('<link href="../css/main.css"/>', one);
    archive.destroy();
    resources.destroy();
    await late;
    await settle();
    steps.destroyed = live.size;
    return steps;
  }, { zip: PACKED, manifest: MANIFEST });
  expect(result).toEqual({
    first: [["a.png", "base.css", "f.woff", "main.css", "with space & ñ (1).png"].map((n) => (n.startsWith("with") ? encodeURIComponent(n) : n)).sort(), 5],
    shared: [6, 6, true],
    afterOne: 2,
    again: [1, 6, true],
    afterAll: 0,
    early: 0,
    destroyed: 0,
  });
});

test("replacements keeps the order when a file is missing", async ({ page }) => {
  const files = { "OEBPS/a.png": PNG, "OEBPS/b.png": Buffer.concat([PNG, PNG]) };
  const result = await page.evaluate(async ({ zip, manifest }) => {
    const { archive, resources } = await open(zip, manifest);
    const all = await resources.replacements();
    await resources.replaceCss();
    const size = async (url?: string) => url && (await (await fetch(url)).blob()).size;
    return [await Promise.all(all.map(size)), resources.urls, resources.relativeTo("/OEBPS/text/c.xhtml"), resources.get("none"), await size(await resources.get("b.png")), await archive.createUrl("/OEBPS/a.png")];
  }, { zip: pack(files), manifest: { x: { href: "gone.png", type: "image/png" }, ...manifest(files) } });
  expect(result.slice(0, 5)).toEqual([[undefined, PNG.length, PNG.length * 2], ["gone.png", "a.png", "b.png"], ["../gone.png", "../a.png", "../b.png"], undefined, PNG.length * 2]);
});

test("embedded pages get their own files", async ({ page }) => {
  const files = { "OEBPS/ch.xhtml": "", "OEBPS/w/widget.xhtml": '<html xmlns="http://www.w3.org/1999/xhtml"><body><img src="../a.png"/><iframe src="widget.xhtml"/></body></html>', "OEBPS/a.png": PNG };
  const { output, contents, live } = await page.evaluate(
    async ({ zip, manifest }) => {
      const { resources } = await open(zip, manifest);
      const output = await resources.substitute('<iframe src="w/widget.xhtml"></iframe>', "/OEBPS/ch.xhtml");
      return { output, contents: await (await fetch(/blob:[^"]+/.exec(output)![0])).text(), live: live.size };
    },
    { zip: pack(files), manifest: manifest(files) },
  );
  expect(output).toMatch(/^<iframe src="blob:[^"]+"><\/iframe>$/);
  expect(contents).toMatch(/<img src="blob:[^"]+"\/><iframe src="widget.xhtml"\/>/);
  expect(live).toBe(2);
});

test("a chapter without the extension of a page is a chapter", async ({ page }) => {
  const files = { "OEBPS/ch1.xhtml": "", "OEBPS/ch2.xml": wrap('<img src="a.png"/>'), "OEBPS/a.png": PNG };
  const items = Object.values(manifest(files)).map((item) => ({ ...item, type: item.href.endsWith(".png") ? item.type : "application/xhtml+xml" }));
  const markup = '<a href="ch2.xml#n1">next</a>';
  const link = await page.evaluate(substitute, { zip: pack(files), manifest: items, markup });
  expect(link.output).toBe(markup);
});

test("files that are not in an archive are given back too", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const request = async (url: string) => {
      if (url === "/gone.png") throw new Error("404");
      return new Blob(["image"]);
    };
    const resources = new E.Resources({ a: { href: "/a.png", type: "image/png" } }, { request, replacements: "blobUrl" });
    const created = await (await fetch(await resources.createUrl("/a.png"))).text();
    const missing = await outcome(resources.createUrl("/gone.png"));
    const during = live.size;
    resources.destroy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { created, missing, during, after: live.size };
  });
  expect(result).toEqual({ created: "image", missing: { error: "File not found: /gone.png" }, during: 1, after: 0 });
});

test("hostile markup and nesting do not hang", async ({ page }) => {
  test.setTimeout(30_000);
  const files: Files = { "OEBPS/a.png": PNG };
  // Each style sheet imports the next one twice, and each drawing holds the next one ten times
  for (let i = 0; i < 40; i++) files[`OEBPS/s${i}.css`] = `@import "s${i + 1}.css"; @import "s${i + 1}.css?2"; @import "s${Math.max(0, i - 1)}.css";`;
  for (let i = 0; i < 12; i++) files[`OEBPS/d${i}.svg`] = `<svg xmlns="http://www.w3.org/2000/svg">${`<image href="d${i + 1}.svg"/>`.repeat(10)}</svg>`;
  const slow = await page.evaluate(async ({ zip, manifest }) => {
    const { resources } = await open(zip, manifest);
    const n = 200_000;
    const cases: Record<string, string> = {
      tags: "<a ".repeat(n),
      quotes: '<a b="'.repeat(n),
      "open tag": "<a " + "b ".repeat(n),
      comments: "<!--".repeat(n),
      cdata: "<![CDATA[".repeat(n),
      styles: "<style>".repeat(n),
      "style without end": "<style ".repeat(n),
      css: `<style>${"url(".repeat(n)}</style>`,
      "css quotes": `<p style='${'url("'.repeat(n)}'>`,
      "css comments": `<style>${"/*".repeat(n)}</style>`,
      "css escapes": `<style>url(${"\\a".repeat(n)}</style>`,
      "css spaces": `<style>url(${" ".repeat(n)}</style>`,
      srcset: `<img srcset="${",".repeat(n)}"/><img srcset="${"a,".repeat(n)}"/><img srcset="a${" ".repeat(n)}"/>`,
      "big data url": `<img src="data:image/png;base64,${"A".repeat(5_000_000)}"/><p style="background:url(data:image/png;base64,${"A".repeat(5_000_000)})"/>`,
      imports: '<link href="s0.css"/><link href="s39.css"/><link href="s20.css"/>',
      nesting: '<img src="d0.svg"/>',
    };
    const slow: Record<string, number> = {};
    for (const [name, markup] of Object.entries(cases)) {
      const start = performance.now();
      await resources.substitute(markup, "/OEBPS/ch.xhtml");
      const time = performance.now() - start;
      if (time > 2000) slow[name] = Math.round(time);
    }
    return slow;
  }, { zip: pack(files), manifest: manifest(files) });
  expect(slow).toEqual({});
});
