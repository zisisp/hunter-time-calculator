# End-to-end tests

One file per pull request in `prs/`. Each opens the site in a real Chrome, or runs the script as the nightly workflow does, and checks what that pull request delivered.

```
npm ci --prefix tools        once
npm ci --prefix e2e          once, not needed where Playwright is installed globally, as in Claude's cloud sessions
node e2e/run.mjs             all tests, about two minutes
node e2e/run.mjs 45 offers   only PR 45 and the files with "offers" in their name
```

On your own computer, set `E2E_BROWSER=chrome` to use the Chrome you have, or run `npx playwright install chromium` in `e2e/`. GitHub runs the same on every pull request (`.github/workflows/e2e.yml`).

## Adding the test of a pull request

1. The number: one more than the newest issue or pull request (`gh api "repos/zisisp/hunter-time-calculator/issues?state=all&per_page=1" --jq '.[0].number'`). If someone was faster, rename the file.
2. Write `prs/pr-NNN-what-it-does.test.mjs`. Test what a visitor sees or does, not how the code does it.
3. See it fail without your change: `git worktree add /tmp/before origin/main`, then `SITE_ROOT=/tmp/before node e2e/run.mjs NNN`.
4. If it replaces earlier behaviour, delete the old test, or the part that no longer holds. A pull request with nothing left goes into `no-test.json` with `replacedBy`.

`prs/pr-057-…` fails when a merged pull request has neither a test nor a line in `no-test.json`.

## Helpers

- `site.mjs`: `visitPage`, `openOffers`, `openBuild` and `startSite` (several visitors or pages on one site) serve the working copy and open it. `leave()` closes the page and fails if it reported an error. Everything outside the site is blocked unless the test answers it with `outside`.
- `openOffers` uses the offers in `fixtures/` and the clock of 2 January 2027, because the real offers change every day. When the shape of `data/offers.json` or `data/shop-prices.json` changes, change the fixtures too.
- The build page uses the live `data/mhn.json`, which changes at night. So compare numbers with each other or with the data, and never write down a damage.
- `repository.mjs`: a copy of the scripts and data with its own `main`, to run what the workflows run. It has no network and cannot reach GitHub.
- `google-account.mjs` stands in for Google and the database of accounts. The real sign-in window is not tested.
- `old-release.mjs`: the scripts that are on `main`, for browsers that still have them.
