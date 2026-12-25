/** The state of the page, and what the tests see as `T` once index.js has added the functions to it. */
export const session = { log: [], errors: [], book: null, rendition: null };

addEventListener("error", (event) => session.errors.push(String(event.message)));
addEventListener("unhandledrejection", (event) => session.errors.push(`unhandled: ${event.reason?.message ?? event.reason}`));
