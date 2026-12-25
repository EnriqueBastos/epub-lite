import { basename } from "node:path";
import { expect, test as base, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { startServer } from "./server.mjs";
import type { Lib, Location, Size } from "./types";

export { expect };
export * from "./measure";
export type * from "./types";

export const PHONE = { width: 390, height: 844 };
export const DESKTOP = { width: 1280, height: 800 };

/** Real books to run the paging tests on as well: BOOKS=/path/a.epub:/path/b.epub */
export const REAL_BOOKS = (process.env.BOOKS ?? "").split(":").filter(Boolean);

export const isRealBook = (book: string) => book.endsWith(".epub");

export const bookName = (book: string) => basename(book, ".epub");

export interface OpenSettings {
  viewport?: Size;
  /** A touch device, whose scroll bars take no room */
  mobile?: boolean;
  as?: "buffer" | "url";
  /** Address on the test server, in place of a book name */
  path?: string;
  options?: Record<string, unknown>;
  book?: Record<string, unknown>;
  target?: string;
  /** Body of a function of `rendition` and `book`, run before anything is shown */
  setup?: string;
}

type Server = Awaited<ReturnType<typeof startServer>>;
type Open = (lib: Lib, book: string, settings?: OpenSettings) => Promise<Reader>;
type Both = (book: string, settings?: OpenSettings) => Promise<{ original: Reader; ours: Reader }>;

/** A page with one library and one book, where the global `T` is the driver. */
export class Reader {
  first!: Location;

  constructor(readonly page: Page, readonly lib: Lib) {}

  call<R, A = undefined>(fn: (argument: A) => R, argument?: A): Promise<Awaited<R>> {
    return this.page.evaluate(fn as never, argument as never) as Promise<Awaited<R>>;
  }

  /** `T.<method>(...args)` */
  do<R = Location>(method: string, ...args: unknown[]): Promise<R> {
    return this.page.evaluate(([name, list]) => (window as any).T[name as string](...(list as unknown[])), [method, args] as const) as Promise<R>;
  }
}

const addressOf = (server: Server, book: string, path?: string) => (path ? server.url + path : server.book(isRealBook(book) ? server.add(book) : book));

async function newPage(browser: Browser, { viewport = PHONE, mobile = false }: OpenSettings) {
  const context = await browser.newContext({ viewport, isMobile: mobile, hasTouch: mobile });
  return context.newPage();
}

export const test = base.extend<{ open: Open; both: Both }, { server: Server }>({
  server: [async ({}, use) => {
    const server = await startServer();
    await use(server);
    await server.close();
  }, { scope: "worker" }],

  open: async ({ browser, server }, use) => {
    const contexts: BrowserContext[] = [];
    await use(async (lib, book, settings = {}) => {
      const page = await newPage(browser, settings);
      contexts.push(page.context());
      await page.goto(server.host(lib));
      const reader = new Reader(page, lib);
      const { as, options, book: bookOptions, target, setup } = settings;
      reader.first = await reader.do("open", addressOf(server, book, settings.path), { as, options, book: bookOptions, target, setup });
      return reader;
    });
    await Promise.all(contexts.map((context) => context.close()));
  },

  both: async ({ open }, use) => {
    await use(async (book, settings) => {
      const [original, ours] = await Promise.all([open("original", book, settings), open("ours", book, settings)]);
      return { original, ours };
    });
  },
});
