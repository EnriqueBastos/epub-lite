import { within } from "./clock.js";
import { plain } from "./reader.js";
import { session } from "./session.js";

const LOAD_TIMEOUT = 1000;

const outline = (items) => items.map(({ id, href, label, parent, subitems }) => ({ id, href, label: label?.trim(), parent: parent ?? null, subitems: outline(subitems ?? []) }));

const loadRoot = (section) => within(section.load(session.book.load.bind(session.book)).catch(() => null), LOAD_TIMEOUT, null);

async function describeSection(index) {
  const section = session.book.spine.get(index);
  const { idref, linear, properties, href, url, canonical, cfiBase } = section;
  const root = await loadRoot(section);
  return { index, idref, linear, properties: plain(properties), href, url, canonical, cfiBase, next: section.next()?.href ?? null, prev: section.prev()?.href ?? null, text: root && root.textContent.replace(/\s+/g, " ").trim() };
}

async function describeSections() {
  const sections = [];
  for (const { index } of session.book.spine.spineItems) sections.push(await describeSection(index));
  return sections;
}

async function coverSize() {
  const url = await session.book.coverUrl();
  return url ? (await (await fetch(url)).blob()).size : null;
}

/** Everything the book says about itself, as plain data. */
export async function model() {
  const { book } = session;
  await book.ready;
  return {
    metadata: plain(book.packaging.metadata),
    manifest: plain(book.packaging.manifest),
    toc: outline(book.navigation.toc),
    landmarks: plain(book.navigation.landmarks),
    pageList: plain(book.pageList?.pageList),
    pages: plain(book.pageList?.pages),
    sections: await describeSections(),
    ends: [book.spine.first()?.href, book.spine.last()?.href],
    cover: await coverSize(),
  };
}
