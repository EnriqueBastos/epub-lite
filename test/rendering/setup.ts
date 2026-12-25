import { test as base, type OpenSettings, type Reader } from "../helpers/harness";

export { DESKTOP, expect } from "../helpers/harness";

/** Runs in the page. `R` has what these specs do with a rendition, next to the `T` of the shared driver. */
function installHelpers() {
  const { T, ePub } = window as any;
  const url = performance.getEntriesByType("resource").map((entry) => entry.name).find((name) => name.includes(".epub"))!;

  const bookData = async () => (await fetch(url)).arrayBuffer();
  const placeOf = ({ start }: any) => [start.index, start.displayed.page];

  const openAgain = async (element: Element | string, options?: object) => {
    const book = ePub(await bookData());
    return { book, rendition: book.renderTo(element, options) };
  };

  const loadedChapters = () => document.querySelectorAll("iframe").length;

  const firstWord = () => T.pieces()[0].text;

  const viewOnScreen = () => T.rendition.manager.views.all().find((view: any) => view.index === T.last().start.index);

  const relocations = () => T.log.filter((entry: any) => entry.type === "relocated").map((entry: any) => placeOf(entry.value));

  (window as any).R = { bookData, placeOf, openAgain, loadedChapters, firstWord, viewOnScreen, relocations };
}

type OpenOurs = (book: string, settings?: OpenSettings) => Promise<Reader>;

export const test = base.extend<{ openOurs: OpenOurs }>({
  openOurs: async ({ open }, use) => {
    await use(async (book, settings) => {
      const reader = await open("ours", book, settings);
      await reader.call(installHelpers);
      return reader;
    });
  },
});
