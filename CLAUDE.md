# Rules for everyone who changes this repository

These hold for the main session, every agent in `.claude/agents` and every skill in `.claude/skills`, and win over anything a skill says or shows in its examples.

## No comments in code

The user's decision: code has no comments. This covers new code, updates, bug fixes, tests, scripts, styles, HTML and workflow files.

- The only comment allowed is a link to the pull request or the action run that solves the problem on that line, with no other words: `// https://github.com/zisisp/hunter-time-calculator/pull/16`. Use it only when the code would look wrong without it.
- Write what a comment would have said into the names, the commit message and the pull request. What the next person must know to change the code safely goes in `docs/CODE_NOTES.md`, or in `docs/HANDOFF.md` if it is about the product or the data.
- When you change a file that still has comments, remove them, and first move to the docs what is written nowhere else.
- No commented-out code, no section dividers, no `TODO`. Report a bug or an idea instead of leaving it in the code.
- Lines that a tool needs are not comments in this sense: `#!/usr/bin/env bash`, a directive that a compiler or linter reads, a licence notice that must stay.
- Third-party code copied into the repository, such as `.claude/skills/impeccable/scripts`, stays as its authors wrote it.

Every pull request runs `tools/comments/check.mjs` (`No comments in code`), and one that adds a comment must not be merged. Run it before you push, after committing: `npm ci --prefix tools`, then `node tools/comments/check.mjs`. Never weaken the check, or the list of what it allows, to get a change through.

Markdown files are documentation, not code; write them as before.
