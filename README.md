# Monster Hunter Now Helper

One static site with a page per tool. No build step.

- **Health timer** (`index.html`): described below.
- **Offer value** (`value.html`): what each web store offer costs and what it is really worth. Prices come from `tools/update-offers.mjs`; euro and yen prices and the in-app packs are in `data/shop-prices.json`.

The site name, page menu and community line are repeated in each page and styled by `assets/site.css`. `assets/site.js` adds the currency and language choice, which all pages share. A new page adds its link to the menu of every page.

## Health timer

Shows how long your hunter needs to regenerate to 30% health, when you can hunt again, and to 100%.

- Set the current HP with the health bar, the +/− buttons or the number field. The times update at once.
- The page remembers your max HP in the browser. It does not remember the current HP, because that changes with time.
- The friend and referral codes have a copy button and a QR code.

The times, with `V` for max HP and `C` for current HP (1 HP counts as 0):

- **To 30%:** `60 × (0.3 − C/V)` minutes, or "Ready" from 30% on
- **To 100%:** `60 × (1 − C/V)` minutes, or "Full"

## Development notes
- The calculator is in `index.html`, and visit counting is in `assets/visit-counter.js`; open the page directly or host it with any static file server.

## Visit statistics
The site counts visits with [GoatCounter](https://www.goatcounter.com): page views, countries, browsers, screen sizes and referring sites, without cookies or identifying visitors. A `used-calculator` event is also counted the first time a visitor changes a value.

The page shows `Unique visitors: N`, from a `new-visitor` event counted once per browser (remembered with a flag in `localStorage`). The same person on another device, or after clearing browser data, counts again. The number can be up to four hours old.

The dashboard is at https://hunter-time-calculator.goatcounter.com. The code is set in `goatCounterCode` in `assets/visit-counter.js`; leave it empty to turn counting off. To count another page, add `<script src="assets/visit-counter.js"></script>` before its `</body>`. The number on the page needs "Allow adding visitor counts on your website" enabled in the GoatCounter settings.

To leave your own visits out, open the page once with `#toggle-goatcounter` at the end of its address.
