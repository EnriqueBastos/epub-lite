# Code style

- Everything in English: names, comments, tests, docs, commits.
- **Atomic functions:** one function does one thing, at one level of abstraction, and its name says what. Up to about 20 lines;
  if a block inside needs a comment to say what it does, it is a function with that name.
- At most three parameters; beyond that, an options object. No boolean flags that make a function do two things.
- Early returns instead of nested conditions. No function both answers a question and changes state.
- Names say the intent, in full words (`visibleViews`, not `vv`). Booleans read as a statement (`isPaginated`, `hasOverflow`).
- No magic numbers: a named constant next to its use.
- No duplicated logic, no dead code, no option nobody uses.
- **No comments** by default. The exception is a *why* the code cannot tell: a browser bug, a compatibility quirk of epub.js, a
  non-obvious order. Never what the code does, never section banners, never commented-out code.
- Public API names are the ones of epub.js, even where these rules would choose another.
- One class per file. A file that passes ~300 lines is probably two.
- Extract to functions of the module rather than to private methods when they do not need much of `this`: they are easier to test,
  and the minifier shortens their names (it cannot shorten the names of methods).
