import { frames, intersect } from "./screen.js";

const widthOf = (rect) => rect.right - rect.left;
const heightOf = (rect) => rect.bottom - rect.top;

function describe(chapter, image) {
  const rect = chapter.map(image.getBoundingClientRect());
  const seen = partOnPage(chapter, image);
  return {
    alt: image.getAttribute("alt"),
    loaded: image.localName === "image" || image.naturalWidth > 0,
    natural: [image.naturalWidth, image.naturalHeight],
    size: [widthOf(rect), heightOf(rect)],
    hidden: Math.round(Math.max(widthOf(rect) - widthOf(seen), heightOf(rect) - heightOf(seen))),
  };
}

const partOnPage = ({ map, clip }, image) => intersect(map(image.getBoundingClientRect()), clip);

export const imagesOnPage = (chapter) => [...chapter.doc.querySelectorAll("img, svg image")].filter((image) => {
  const seen = partOnPage(chapter, image);
  return widthOf(seen) > 1 && heightOf(seen) > 1;
});

/** Pictures with some part on the page; `hidden` is how many pixels of it are cut off. */
export const pictures = () => frames().flatMap((chapter) => imagesOnPage(chapter).map((image) => describe(chapter, image)));
