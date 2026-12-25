export const VERSION = "0.1.0";

/** Events of the book pages that the rendition forwards. */
export const DOM_EVENTS = [
  "keydown",
  "keyup",
  "keypress",
  "mouseup",
  "mousedown",
  "mousemove",
  "click",
  "touchend",
  "touchstart",
  "touchmove",
] as const;

/** Same names as epub.js. */
export const EVENTS = {
  BOOK: {
    OPEN_FAILED: "openFailed",
  },
  CONTENTS: {
    EXPAND: "expand",
    RESIZE: "resize",
    SELECTED: "selected",
    SELECTED_RANGE: "selectedRange",
    LINK_CLICKED: "linkClicked",
  },
  LOCATIONS: {
    CHANGED: "changed",
  },
  MANAGERS: {
    RESIZE: "resize",
    RESIZED: "resized",
    ORIENTATION_CHANGE: "orientationchange",
    ADDED: "added",
    SCROLL: "scroll",
    SCROLLED: "scrolled",
    REMOVED: "removed",
  },
  VIEWS: {
    AXIS: "axis",
    WRITING_MODE: "writingMode",
    LOAD_ERROR: "loaderror",
    RENDERED: "rendered",
    RESIZED: "resized",
    DISPLAYED: "displayed",
    SHOWN: "shown",
    HIDDEN: "hidden",
    MARK_CLICKED: "markClicked",
  },
  RENDITION: {
    STARTED: "started",
    ATTACHED: "attached",
    DISPLAYED: "displayed",
    DISPLAY_ERROR: "displayerror",
    RENDERED: "rendered",
    REMOVED: "removed",
    RESIZED: "resized",
    ORIENTATION_CHANGE: "orientationchange",
    LOCATION_CHANGED: "locationChanged",
    RELOCATED: "relocated",
    MARK_CLICKED: "markClicked",
    SELECTED: "selected",
    LAYOUT: "layout",
  },
  LAYOUT: {
    UPDATED: "updated",
  },
  ANNOTATION: {
    ATTACH: "attach",
    DETACH: "detach",
  },
} as const;
