import Book from "./book";
import Contents from "./contents";
import EpubCFI from "./epubcfi";
import Layout from "./layout";
import Rendition from "./rendition";
import type { BookInput, BookOptions } from "./types";
import { VERSION } from "./utils/constants";
import * as utils from "./utils/core";

/** Opens a book: `ePub("/book.epub")`, `ePub(arrayBuffer)`, or `ePub()` to open it later. */
function ePub(input?: BookInput | BookOptions, options?: BookOptions): Book {
  return new Book(input, options);
}

ePub.VERSION = VERSION;
ePub.Book = Book;
ePub.Rendition = Rendition;
ePub.Contents = Contents;
ePub.CFI = EpubCFI;
ePub.utils = utils;

export default ePub;
export { Book, Contents, EpubCFI, Layout, Rendition };
export type { BookInput, BookOptions, NavItem } from "./types";
export type { DisplayedLocation, Location, RenditionOptions } from "./rendition";
