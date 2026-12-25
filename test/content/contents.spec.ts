import { expect, html, paragraphs, test } from "./page";

declare const E: any, chapter: any, frames: any;

test("tells once per frame that the text has another size", async ({ page }) => {
  const result = await page.evaluate(async (source) => {
    const { contents, doc } = await chapter(source);
    await frames(4);
    const events: string[] = [];
    contents.on("resize", () => events.push("resize"));
    contents.on("expand", () => events.push("expand"));
    const before = contents.textWidth();
    doc.body.style.fontSize = "30px";
    doc.body.append(doc.createElement("p"));
    await frames(6);
    const wider = contents.textWidth() > before;
    const { length } = events;
    contents.destroy();
    doc.body.style.fontSize = "10px";
    await frames(6);
    return { wider, length, after: events.length - length };
  }, html(paragraphs(30)));
  expect(result.wider).toBe(true);
  expect(result.length).toBeGreaterThan(0);
  expect(result.length).toBeLessThan(3);
  expect(result.after).toBe(0);
});

test("a selection is told once it rests, with its range", async ({ page }) => {
  const result = await page.evaluate(async (source) => {
    const { contents, doc } = await chapter(source);
    const selected: string[] = [];
    let computed = 0;
    const { cfiFromRange } = contents;
    contents.cfiFromRange = function (...args: unknown[]) { computed++; return cfiFromRange.apply(this, args); };
    contents.on("selected", (cfi: string) => selected.push(cfi));
    const text = doc.querySelector("p").firstChild;
    for (let i = 1; i < 40; i++) {
      doc.getSelection().setBaseAndExtent(text, 0, text, i);
      await frames(1);
    }
    await new Promise((done) => setTimeout(done, 500));
    return { selected, computed, text: contents.range(selected[0]).toString().length };
  }, html(paragraphs(3)));
  expect(result.selected).toHaveLength(1);
  expect(result.computed).toBeLessThan(3);
  expect(result.text).toBe(39);
});

test("links: inside the book are told, outside open in another window", async ({ page }) => {
  const result = await page.evaluate(async (source) => {
    const { contents, doc } = await chapter(source);
    const clicked: string[] = [];
    contents.on("linkClicked", (href: string) => clicked.push(href));
    const outside = doc.querySelector("#out");
    // So that the test does not leave
    doc.addEventListener("click", (event: Event) => event.preventDefault());
    doc.querySelector("#in").click();
    doc.querySelector("#in b").click();
    outside.click();
    return { clicked: clicked.length, hash: clicked[0]?.endsWith("two.xhtml#x"), target: outside.target };
  }, html(`<a id="in" href="two.xhtml#x">in <b>bold</b></a> <a id="out" href=" https://example.com/">out</a>`));
  expect(result).toEqual({ clicked: 2, hash: true, target: "_blank" });
});

test("styles added from outside", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { contents, doc } = await chapter("<p class='a'>text</p>");
    const p = doc.querySelector("p");
    const color = () => getComputedStyle(p).color;
    const seen: unknown[] = [];
    seen.push(await contents.addStylesheet("http://epub.test/a.css"), color());
    await contents.addStylesheetRules({ ".a": { color: "rgb(4, 5, 6) !important" } }, "k");
    seen.push(color());
    await contents.addStylesheetRules({ ".a": [{ color: "rgb(7, 8, 9)" }, { margin: "3px" }] }, "k");
    seen.push(color(), getComputedStyle(p).marginTop);
    seen.push(contents.css("color", "rgb(9, 9, 9)", true));
    contents.addClass("one");
    seen.push(doc.body.className);
    contents.removeClass("one");
    seen.push(doc.body.className);
    return seen;
  });
  expect(result).toEqual([true, "rgb(1, 2, 3)", "rgb(4, 5, 6)", "rgb(7, 8, 9)", "3px", "rgb(9, 9, 9)", "one", ""]);
});

test("themes replace what they had written", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { contents, doc } = await chapter("<p>text</p>");
    const themes = new E.Themes({ restyle: (change) => change(contents), hooks: { content: { register() {} } } });
    const style = () => getComputedStyle(doc.body);
    themes.register("dark", { body: { color: "rgb(200, 200, 200)", background: "black" } });
    themes.register("light", { body: { color: "rgb(10, 10, 10)" } });
    themes.select("dark");
    const count = doc.querySelectorAll("style").length;
    const seen = [style().color];
    for (let i = 0; i < 20; i++) themes.select(i % 2 ? "dark" : "light");
    themes.select("light");
    seen.push(style().color, style().backgroundColor, doc.body.className);
    themes.fontSize("150%");
    seen.push(style().fontSize);
    themes.removeOverride("font-size");
    seen.push(style().fontSize);
    return { seen, more: doc.querySelectorAll("style").length - count };
  });
  expect(result).toEqual({ seen: ["rgb(200, 200, 200)", "rgb(10, 10, 10)", "rgba(0, 0, 0, 0)", "light", "24px", "16px"], more: 0 });
});

test("a theme that is taken away while it loads does not leave anyone waiting", async ({ page }) => {
  await page.route("http://epub.test/slow.css", () => {});
  const outcome = await page.evaluate(async () => {
    const { contents } = await chapter("<p>text</p>");
    const added = contents.addStylesheet("http://epub.test/slow.css", "slow");
    contents.removeStylesheet("slow");
    return Promise.race([added, new Promise((done) => setTimeout(done, 1000, "waiting"))]);
  });
  expect(outcome).toBe(false);
});

test("a style that was asked for survives another size, and gives way to the layout when it is removed", async ({ page }) => {
  const paddings = await page.evaluate(async (source) => {
    const { contents, doc, layout } = await chapter(source);
    const padding = () => getComputedStyle(doc.body).paddingTop;
    const seen = [padding(), contents.css("padding-top", "47px")];
    layout.calculate(500, 500);
    layout.format(contents);
    seen.push(padding());
    contents.css("padding-top");
    return [...seen, padding()];
  }, html(paragraphs(2)));
  expect(paddings).toEqual(["20px", "47px", "47px", "20px"]);
});

test("the position of an anchor that is not shown is the one of what follows it", async ({ page }) => {
  const [anchor, following] = await page.evaluate(async (source) => {
    const { contents, doc } = await chapter(source);
    return [contents.locationOf("#page"), doc.querySelector("#next").getClientRects()[0]].map(({ left, top }) => [left, top].map(Math.round));
  }, html(`${paragraphs(20)}<span id="page" style="display:none">12</span><p id="next">${paragraphs(1)}</p>`));
  expect(anchor[0]).toBeGreaterThan(400);
  expect(anchor[0]).toBe(following[0]);
});

test("the areas of an image map are links too", async ({ page }) => {
  const clicked = await page.evaluate(async () => {
    const { contents, doc } = await chapter(`<map name="m"><area shape="default" href="two.xhtml"/></map>`);
    return new Promise((done) => {
      contents.on("linkClicked", done);
      doc.querySelector("area").click();
    });
  });
  expect(clicked).toContain("two.xhtml");
});
