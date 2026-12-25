# epub-lite

EPUB reader for the browser. A TypeScript rewrite of [epub.js](https://github.com/futurepress/epub.js) 0.3.93 with the same API and
the same CFIs, no dependencies, and less work per page.

- **Drop-in**: code written for epub.js keeps working, and so do the positions that readers have saved.
- **Any framework**: ES modules, CommonJS, one file for `<script>`, and an `<epub-viewer>` element. It can be imported on a server.
- **Paginated or scrolled**, one or two pages, fixed layout, right-to-left and vertical text, themes, annotations, search, offline storage.

## Compared with epub.js

| | epub.js 0.3.93 | epub-lite |
|---|---|---|
| `<script>` build, gzip | 90.1 KB, with JSZip | **44.2 KB** |
| Installed from npm | 12.2 MB, 30 packages | **0.5 MB, 1 package** |
| Open → first page | 358 / 234 ms | **199 / 160 ms** |
| Page turn → `relocated` | 71 / 67 ms | **6 / 5 ms** |
| Page turn → painted | 36 / 35 ms | **19 / 18 ms** |
| Next chapter, after reading for a second | 586 / 433 ms | **34 / 28 ms** |
| Blank screen in that change | 524 / 376 ms | **none** |
| `locations.generate()` | 1065 / 1648 ms | **210 / 210 ms** |
| Larger text in the longest chapter | **324 / 172 ms** | 391 / 204 ms |
| JS memory with the book open | **2.6 / 2.6 MB** | 3.0 / 3.0 MB |

*Pride and Prejudice* / *Moby-Dick* from Project Gutenberg, 390 × 844, Chromium with the processor slowed down 4 times, median of 5.
A change of text size takes longer because the reader is kept at the same text. Measure it with `npm run bench -- book.epub`.

## Install

```sh
npm install epub-lite
```

## Quick start

```js
import ePub from "epub-lite";

const book = ePub("/book.epub"); // or an ArrayBuffer, a Blob, a File
const rendition = book.renderTo("viewer", { width: "100%", height: 600 });
rendition.display();
document.getElementById("next").onclick = () => rendition.next();
```

The [documentation of epub.js](http://epubjs.org/documentation/0.3/) applies.

## The element

```html
<script type="module">
  import "epub-lite/element";
</script>

<epub-viewer src="/book.epub" flow="paginated" font-size="120%" style="height: 600px"></epub-viewer>
```

| | |
|---|---|
| Attributes and properties | `src`, `location` (CFI, href, index, or a fraction such as `0.5`), `flow`, `spread`, `manager`, `font-size` (`fontSize`) |
| Properties only | `theme` (CSS rules as an object, or the address of a style sheet), `options` (any other option of `ePub()` and `renderTo()`, read when a book is opened) |
| Methods | `next()`, `prev()`, `display(target)` |
| Events | `ready`, `relocated`, `rendered`, `selected`, `bookerror`, with the data in `event.detail` |
| Everything else | `viewer.book` and `viewer.rendition`, there from `ready` on |

`location` always has the current CFI, and it can be bound both ways: writing back what `relocated` gives does nothing. Removing the
element frees the book; putting it back opens it at the same place. A `location` between 0 and 1 goes through the whole book to
measure it, the first time.

## Frameworks

Each example is a whole component, built and run in a browser with the version given.

| | With |
|---|---|
| React 19 | [the element](examples/react.tsx), [without it](examples/react-core.tsx) |
| Next.js 16 | [client only](examples/next.tsx) |
| Vue 3 | [the element](examples/vue.vue) |
| Svelte 5 | [the element](examples/svelte.svelte) |
| Angular 22 | [the element](examples/angular.ts) |
| Solid 1 and 2 | [the element](examples/solid.jsx) |
| No framework | [the element](examples/element.html), [`<script>`](examples/script-tag.html) |

```jsx
<epub-viewer src={url} location={cfi} onrelocated={(event) => setCfi(event.detail.start.cfi)} />
```

Without the element it is the same in all of them: `renderTo()` when the container is in the page, `book.destroy()` when it goes.

In TypeScript, `document.querySelector("epub-viewer")` and its events are typed. For JSX in React, add this once:

```ts
import type { EpubViewerElement, EpubViewerJSX } from "epub-lite/element";

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "epub-viewer": DetailedHTMLProps<HTMLAttributes<EpubViewerElement>, EpubViewerElement> & EpubViewerJSX;
    }
  }
}
```

## Coming from epub.js

Change one line in `package.json`, and leave the code as it is:

```json
"epubjs": "npm:epub-lite"
```

With `<script>`, use `dist/epub.min.js` and take JSZip out. Libraries that depend on epub.js can use it too, through the `overrides`
of npm; `react-reader` 2.0.15 and `vue-reader` 1.3.9 have been tried.

[What is different](docs/architecture.md#differences-from-epubjs).

## WebView and offline

`dist/epub.min.js` is all that a page needs. It can be written inside the HTML, for a page without an address or a connection, such as
one in a React Native WebView:

```js
const html = `
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <div id="viewer" style="height: 100vh"></div>
  <script>${library}</script>
  <script>
    const rendition = ePub("${bookInBase64}", { encoding: "base64" }).renderTo("viewer", { width: "100%", height: "100%" });
    rendition.on("relocated", (location) => window.ReactNativeWebView?.postMessage(JSON.stringify(location)));
    rendition.display();
  </script>`;
```

In a web app, `ePub(url, { store: "name" })` keeps what is read in IndexedDB.

## Books you do not trust

Chapters are shown in a sandboxed `<iframe>` and run no scripts, unless `allowScriptedContent` is set. That does not cover what a
reader opens in a tab of its own: a drawing (SVG) of the book, with "Open image in new tab", runs its scripts with the origin of your
app. epub.js has the same problem. If people can open any book, serve the page with a content security policy without
`'unsafe-inline'`, such as `script-src 'self'`: it covers those tabs too.

## Browsers

Books are unzipped by the browser in Chrome 103, Safari 16.4 and Firefox 113 or later, and by a JavaScript fallback before those.
The tests run in Chromium only. It has also been tried in an Android app, in a React Native WebView. Safari and Firefox have not been
tested.

## Development

`npm test` builds and runs the tests, which compare it with epub.js. How it is made: [architecture](docs/architecture.md),
[code style](docs/code-style.md).

A GitHub release whose tag is the version in `package.json`, such as `v0.1.0`, publishes it to npm.

## Licence

[BSD-2-Clause](LICENSE). A derivative work of [epub.js](https://github.com/futurepress/epub.js), by Fred Chasen and FuturePress
(BSD-2-Clause). Its layer of highlights is based on [marks-pane](https://github.com/fchasen/marks), by Fred Chasen (MIT). This project
is independent: neither of them endorses it.

If you distribute an app with epub-lite inside, include the text of [LICENSE](LICENSE) in its notices.
