# Monster Hunter Now Helper

One static site with a page per tool. No build step.

- **Health timer** (`index.html`): described below.
- **Offer value** (`value.html`): what each web store offer costs and what it is really worth. Prices come from `tools/update-offers.mjs`; euro and yen prices and the in-app packs are in `data/shop-prices.json`.

The page menu and community line are repeated in each page. `DESIGN.md` describes the look, `assets/site.css` holds its tokens and shared parts, and `assets/site.js` adds the choice of currency, language and colors, and the sheets. `assets/theme.js` sets the colors before the page is drawn. A new page adds its link to the menu of every page. Icon and font credits are in `assets/icons/CREDITS.md`.

## Accounts

Signing in with Google is optional and makes a visitor's choices follow them to other devices. It runs on Firebase, straight from the browser, and the button hides if `assets/account-config.js` is set to `null`. Setup, stored data and tests: `docs/ACCOUNTS.md`.

## Bugs and ideas

Every page ends with two links, built by `buildContact` in `assets/site.js`: **Report a bug** opens the bug form with the page already filled in, and **Forum** opens the Discussions. Both live in [`zisisp/mhn-helper-forum`](https://github.com/zisisp/mhn-helper-forum), a public repository without code; its `.github/ISSUE_TEMPLATE` holds the form. Anyone can read both; writing needs a GitHub account. What agents find goes to a private board instead, and a daily refinement recommends what to do: `.claude/skills/refine-board/SKILL.md`.

## Version and update date

Every page ends with the version and the day of the last update, from `data/site.json`. `.github/workflows/site-version.yml` keeps them right, so a pull request leaves the file alone:

- A merge that changes a page, `assets/` or `data/` raises the version by one step (1.0, 1.1, and after 1.9 comes 1.10) and sets the date.
- The nightly offers and game data updates move only the date, and only when something really changed.
- For a big release, write the new version, such as `2.0`, in `data/site.json` in its pull request. It is published as written.

## Health timer

Shows how long your hunter needs to regenerate to 30% health, when you can hunt again, and to 100%.

- Drag the health level, tap + and −, or tap the number to type it. The times update at once.
- The page remembers your max HP in the browser. It does not remember the current HP, because that changes with time.
- The friend and referral codes, with a QR code, open from the row under the timer. Tap a code to copy it.

The times, with `V` for max HP and `C` for current HP (1 HP counts as 0):

- **To 30%:** `60 × (0.3 − C/V)` minutes, or "Ready" from 30% on
- **HP at 30%:** `0.3 × V`, rounded up to a whole HP (36 of 120)
- **To 100%:** `60 × (1 − C/V)` minutes, or "Full"

## Development notes
- The calculator is in `assets/timer.js`, and visit counting is in `assets/visit-counter.js`; open the page directly or host it with any static file server.

## Visit statistics
The site counts visits with [GoatCounter](https://www.goatcounter.com): page views, countries, browsers, screen sizes and referring sites, without cookies or identifying visitors. A `used-calculator` event is also counted the first time a visitor changes a value.

The page shows `Unique visitors: N`, from a `new-visitor` event counted once per browser (remembered with a flag in `localStorage`). The same person on another device, or after clearing browser data, counts again. The number can be up to four hours old.

The dashboard is at https://hunter-time-calculator.goatcounter.com. The code is set in `goatCounterCode` in `assets/visit-counter.js`; leave it empty to turn counting off. To count another page, add `<script src="assets/visit-counter.js"></script>` before its `</body>`. The number on the page needs "Allow adding visitor counts on your website" enabled in the GoatCounter settings.

To leave your own visits out, open the page once with `#toggle-goatcounter` at the end of its address.
