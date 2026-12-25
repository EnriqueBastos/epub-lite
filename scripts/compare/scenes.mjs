const DARK = { theme: "dark" };
const SCROLLED = { flow: "scrolled-doc" };

const on = (device) => (at, options) => ({ device, at, ...options });

const phone = on("phone");
const tablet = on("tablet");
const desktop = on("desktop");

/** `at` is an address in the book, or [index of the chapter, fraction of its text]. */
const FIXTURE_SCENES = {
  novel: [
    phone([1, 0]), phone([2, 0.5]), tablet([3, 0.3]), desktop([4, 0.4]), phone([4, 0.6], DARK), phone([5, 0.4], { fontSize: "150%" }),
    desktop([2, 0], { ...DARK, fontSize: "120%" }), phone([3, 0], SCROLLED), phone("cover.xhtml"), desktop("cover.xhtml"), phone([2, 0.4], { hasHighlight: true }),
  ],
  illustrated: [
    phone("cover.xhtml"), phone([1, 0]), phone([2, 0]), phone([2, 0.35]), phone([3, 0.3]), phone([4, 0.4]), phone([5, 0.3]),
    desktop([3, 0.2]), desktop([4, 0.4]), tablet([6, 0.6]), phone([2, 0.4], DARK), phone([4, 0], SCROLLED),
  ],
  typography: [
    phone([0, 0]), phone([0, 0.5]), phone([1, 0]), phone([1, 0.95]), phone([2, 0.7]), phone([3, 0]), phone([3, 0.5]), phone([4, 0.4]),
    phone("headings.xhtml#broken"), phone([5, 0]), phone([5, 0.6]), desktop([1, 0]), desktop([3, 0.4]), phone([4, 0.2], { fontSize: "160%" }),
  ],
  arabic: [phone([0, 0]), phone([1, 0.5]), desktop([2, 0.4]), phone([2, 0.5], DARK)],
  vertical: [phone([0, 0]), phone([1, 0.5]), desktop([2, 0.3])],
  cjk: [phone([0, 0]), phone([1, 0.5]), desktop([2, 0.4])],
  fixed: [phone("page-1.xhtml"), desktop("page-1.xhtml"), desktop("page-4.xhtml"), tablet("page-3.xhtml")],
  epub2: [phone([0, 0]), desktop([1, 0.3])],
  malformed: [phone("entity.xhtml"), phone("unclosed.xhtml")],
  missing: [phone("one.xhtml")],
  names: [phone("%E7%AC%AC%E4%BA%8C%E7%AB%A0.xhtml")],
};

/** For any other book. The chapter is a fraction of the number of chapters. */
const REAL_BOOK_SCENES = [
  phone([0, 0]), phone([0.2, 0]), phone([0.35, 0.5]), tablet([0.5, 0.3]), desktop([0.5, 0.6]), phone([0.6, 0.4], DARK), phone([0.4, 0.7], { fontSize: "140%" }),
  desktop([0.7, 0.2], DARK), phone([0.3, 0], SCROLLED),
];

const FILM_SCENES = [
  phone([0.4, 0], { change: "next chapter" }), phone([0.4, 0], { change: "previous chapter" }), phone([0.4, 0], { change: "jump to a chapter" }), phone([0.4, 0.5], { change: "larger text" }),
  desktop([0.4, 0], { ...DARK, change: "next chapter" }), desktop([0.4, 0.5], { change: "larger text" }),
];

const FILM_BOOKS = ["novel", "illustrated", "typography", "arabic"];

export const DEVICES = {
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
};

export const defaultBooks = (isFilm) => (isFilm ? FILM_BOOKS : Object.keys(FIXTURE_SCENES));

export const scenesOf = (book, isFilm) => (isFilm ? FILM_SCENES : FIXTURE_SCENES[book] ?? REAL_BOOK_SCENES);

export const isFraction = (value) => value > 0 && value < 1;
