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

## Every pull request brings its end-to-end test

The user's decision: each pull request has a test that opens the site as a visitor would and proves that what it delivers works, now and after later changes.

- Add `e2e/prs/pr-NNN-what-it-does.test.mjs`, with the number of your pull request in three digits. How, and the helpers to use: `e2e/README.md`.
- A pull request that deliberately changes what an earlier one did replaces its test. Delete the old file, or only the part that no longer holds. If nothing of it is left, add its number to `e2e/no-test.json` with `replacedBy`.
- When another test fails and you did not mean to change that behaviour, your change is wrong, not the test.
- Only a pull request that changes nothing a person or a workflow can notice goes without a test, as a line with the reason in `e2e/no-test.json`.
- Run `node e2e/run.mjs` before you push. The `End-to-end tests` action runs the same on every pull request, and one that fails must not be merged.
