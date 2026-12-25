// The package marks-pane that epub.js uses, with two differences: marks get a single "click", for mouse and touch alike and
// never "touchstart", so whoever listens to both is called once; and `pane.destroy()` removes everything.
export { lineBoxes } from "./marks/lines";
export { Highlight, Mark, Underline } from "./marks/mark";
export { Pane } from "./marks/pane";
