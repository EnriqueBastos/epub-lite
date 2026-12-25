import type { Rendition } from "../rendition";
import type { EpubViewerProperties } from "./types";

type Change = (rendition: Rendition, value: any) => void;

/** What can change without opening the book again. */
export const CHANGES: { [Name in keyof EpubViewerProperties]?: Change } = {
  flow: (rendition, flow) => rendition.flow(flow ?? "auto"),
  spread: (rendition, spread) => rendition.spread(spread ?? "auto"),
  theme: ({ themes }, theme) => themes.default(theme ?? {}),
  fontSize: ({ themes }, size) => (size ? themes.fontSize(size) : themes.removeOverride("font-size")),
};
