# Architecture

epub-lite is a TypeScript rewrite of [epub.js](https://github.com/futurepress/epub.js) 0.3.93: same public API, same
CFIs, no dependencies, and far less work per page.

## Goals, in order

1. **Drop-in.** Code written for epub.js 0.3.93 keeps working: names, arguments, events, event payloads, CFIs.
   A deliberate difference must be better for the reader and listed under [Differences](#differences-from-epubjs).
2. **Fast.** Do only what the page being shown needs. Never touch the whole book on open, nor the whole chapter on a page turn.
3. **Small.** No runtime dependencies. Prefer the platform over code.
4. **Any framework.** Plain ES modules and DOM, a global build for `<script>`, and a custom element.
   Importing the package must not touch `window` or `document` (server-side rendering).

## Modules

One class per file, same boundaries as epub.js, so its documentation still applies.

| Layer | Files | Does |
|---|---|---|
| Data | `zip` (`zip/`), `inflate` (`inflate/`), `file-source`, `archive`, `store`, `resources` (`resources/`), `utils/{url,path,mime,request,decode,markup}` | Bytes in, text / documents / object URLs out |
| Model | `book`, `container`, `packaging`, `navigation`, `pagelist`, `displayoptions`, `spine`, `section`, `epubcfi`, `locations`, `utils/dom` | What the book says. No layout |
| Content | `contents`, `mapping`, `layout`, `themes`, `annotations`, `marks` | One chapter's document: measuring, styling, marking |
| Rendering | `rendition`, `managers/default`, `managers/continuous` with `managers/continuous/*` (a chunk of its own in the ESM build), `managers/helpers/{stage,views,snap}`, `views/iframe` | Which chapters are on screen and where |
| Entry | `index`, `global`, `element` | ESM/CJS entry, `window.ePub`, `<epub-viewer>` |

Shared helpers: `utils/{core,emitter,hook,queue,constants}`. Classes that emit events `extend Emitter`.

## Contracts between layers

### Data

- `Archive.open(input, isBase64?)` takes ArrayBuffer, Uint8Array, Blob or base64 string. It reads the ZIP directory only;
  an entry is inflated the first time it is asked for. A Blob is read by slices, never whole.
- `Archive.request(url, type?)`, `getText`, `getBlob`, `getBase64`, `createUrl`, `revokeUrl`, `destroy` as in epub.js. A missing or
  corrupt entry **rejects** with an `Error`; it never leaves a promise pending.
- `Resources.substitute(output, sectionUrl): Promise<string>` rewrites the references of one chapter. Only the assets that
  chapter refers to are read (CSS followed through `url()` and `@import`). Assets are shared between chapters and counted:
  `Resources.release(sectionUrl)` gives back the ones no other chapter uses.
- `Resources.replacements()`, `replaceCss()`, `get()` stay for whoever calls them; nobody calls them on open.

### Model

- `Section.load(request)` / `render(request)` / `unload()` / `find()` / `search()` / `cfiFromRange()` / `cfiFromElement()`.
  `render` triggers `hooks.content` with the parsed document, serializes it, then triggers `hooks.serialize`; a serialize hook
  replaces `section.output`.
- `Book.opened` rejects if the book cannot be opened. `Book.destroy()` may be called at any time, also while opening.

### View (`views/iframe`)

- `display(request)` loads the chapter in an iframe that is laid out but **not visible**; it resolves once content hooks,
  stylesheets and fonts (with a short time limit) are in, so its size is final. `show()` / `hide()` only change visibility.
- **An iframe is never moved in the DOM**: moving it reloads it. A view is attached where it will be shown.
- `view.contents` is the `Contents`; `width()`, `height()`, `position()`, `offset()`, `locationOf(target)`, `setLayout(layout)`,
  `highlight/underline/mark` and their `un…` as in epub.js. Emits `resized` with `{ width, height, widthDelta, heightDelta }`.

### Managers

- The page on screen stays until the next one is ready to be shown (no blank frame between chapters).
- After a page is shown the neighbouring chapters are prepared in idle time (`preload`, default `true`), one at a time, and at most
  one on each side is kept.
- Anything that reflows a chapter (font size, theme, late font or image, resize) keeps the reader on the text they were reading.
- `currentLocation()` does not write to the DOM.

### Mapping

- `Mapping.page(contents, cfiBase, start, end)` returns `{ start, end }` CFIs of the text visible between two offsets,
  measuring only a handful of text nodes (search, not scan).

## Differences from epub.js

Compared with epub.js 0.3.93. Whatever is not here is meant to work the same; if it does not, it is a bug.

**Installing**

- No dependencies: the global build does not need JSZip, and `localforage`, `core-js` and the rest are not installed.
- Only the package itself, `/element`, `/types/*` and `/dist/*` can be imported. There is no `epubjs/lib` nor `epubjs/src`.
- `ePub.utils` has only `defer`, `isNumber`, `isFloat` and `uniqueId`; there is no global `EPUBJS_VERSION`.
- With a bundler, the code of `manager: "continuous"` is a separate chunk, loaded when it is used.
- What epub.js marks as private, or has only for itself, is not always there: `navigation.getByIndex()`, `spine.prepend()`,
  `annotations._annotations`, the listeners of `Contents`, the steps of `EpubCFI`...
- A link to a drawing or an XML file of the book stays as it is, and is not turned into an address: it would run its scripts as part
  of the app in a new tab. A drawing can still be shown as an image.

**Opening**

- A book that cannot be opened rejects `book.opened`, `book.ready` and `book.loaded.*`, which stayed pending. `openFailed` is still emitted.
- Errors are always `Error` objects. Those of the archive were plain objects.
- A `Blob` or `File` is read by parts, so a large file does not have to fit in memory.
- Chapters that are not well-formed XML are repaired and shown whole, instead of cut at the first mistake.
- `book.destroy()` can be called at any time, also while the book is opening.

**Showing pages**

- The chapters next to the current one are prepared in advance. `rendition.getContents()` gives only what is on screen, but content
  hooks (`rendition.hooks.content`, `book.spine.hooks`) run when a chapter is prepared, before it is shown. `preload: false` avoids it.
- The page stays on screen until the next one is ready: there is no blank page between chapters.
- `next()`, `prev()` and `display()` resolve after `relocated` has been emitted, and `rendered` always comes before `relocated`.
- A `display()` that is overtaken by another one resolves with `undefined`.
- `display()` of a chapter that cannot be read rejects, where it stayed pending, and does not block what comes next. `next()` and
  `prev()` go past it and emit `displayerror`.
- A change of size, font, theme, flow or spread keeps the reader at the same text and emits `relocated`.
- The first scroll after a chapter is shown is reported too.
- In vertical text a page counts as one, not as two; in scrolled flow, `displayed.page` is never greater than `displayed.total`.
- In scrolled flow the text leaves room for the scroll bar, which could cover it.
- A book put in a hidden element appears when the element is shown.
- `snap` uses the scroll snapping of the browser. Its options (`duration`, `easing`...) have no effect.
- There is no `unload` listener on the window, which kept the page out of the back/forward cache.

**Styles**

- The default styles have no specificity, so those of the book always win. Those of epub.js for pictures were `!important`.
- Headings stay with the text that follows, pictures keep their proportions, and long words, wide tables and `<pre>` are kept inside the page.

**CFIs, locations and search**

- CFIs are the same strings. With `ignoreClass`, comments no longer shift them.
- `locations.generate()` makes the same list without pausing between chapters, in short tasks. A chapter that cannot be read is left out.
- `section.find()` also finds text that is split between elements or lines.

**Resources**

- Pictures, fonts and styles are read when a chapter that uses them is prepared, and their blob URLs are revoked when no loaded chapter
  uses them. A URL taken from a chapter does not outlive it; `book.archive.createUrl()` gives one that does.
- `book.resources.replacementUrls` is empty until `book.resources.replacements()` is called.
- Books saved with `store` go straight to IndexedDB, in the same format: those saved by epub.js can still be read.

**Annotations and events**

- A tap on an annotation is told once. It was told twice, for `touchstart` and for `click`.
- `keypress` is forwarded. epub.js listened to `keypressed`, which does not exist.
- `navigator.epubReadingSystem` is also there for the scripts of the book, in their own window.
