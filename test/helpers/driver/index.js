// Drives either library through the public API of epub.js, and measures what is on screen by itself, from client rects,
// so that no library is judged by its own word.
import { blankTime, watchBlank, watchFrames } from "./blank.js";
import { blobs } from "./blobs.js";
import * as cfi from "./cfi.js";
import * as clock from "./clock.js";
import { model } from "./model.js";
import { pictures } from "./pictures.js";
import * as reader from "./reader.js";
import * as screen from "./screen.js";
import { session } from "./session.js";
import * as text from "./text.js";
import { truth } from "./truth.js";
import { walk } from "./walk.js";

window.T = Object.assign(session, clock, screen, text, cfi, reader, { blobs, blankTime, model, pictures, truth, walk, watchBlank, watchFrames });
