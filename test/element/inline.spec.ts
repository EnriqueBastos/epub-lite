import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import { buildSync } from "esbuild";
import { fixture } from "../fixtures.mjs";

const library = buildSync({
  entryPoints: [fileURLToPath(new URL("../../src/global.ts", import.meta.url))],
  bundle: true,
  minify: true,
  target: "es2020",
  write: false,
}).outputFiles[0].text;

const html = `<!DOCTYPE html><div id="viewer" style="height: 600px"></div><script>${library}</script><script>
  window.rendition = ePub("${fixture("illustrated").bytes.toString("base64")}", { encoding: "base64" }).renderTo("viewer", { width: "100%", height: "100%" });
  window.shown = rendition.display();
</script>`;

const readPage = async () => {
  const { shown, rendition } = window as any;
  await shown;
  await rendition.next();
  const pictures = [...rendition.getContents()[0].document.images] as HTMLImageElement[];
  return { cfi: rendition.location.start.cfi, isBroken: pictures.some((picture) => !picture.naturalWidth) };
};

test("works written inside a page without an address or a connection", async ({ browser }) => {
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  await page.goto(`data:text/html;base64,${Buffer.from(html).toString("base64")}`);
  expect(await page.evaluate(readPage)).toEqual({ cfi: expect.stringMatching(/^epubcfi/), isBroken: false });
  await context.close();
});
