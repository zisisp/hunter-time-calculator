# Handoff: Monster Hunter Now Helper

State of the work on 2026-12-25, for whoever continues it. Branch: `claude/mhn-build-optimizer`.
Talk to the user in Greek. Page copy, code and docs are in English.

## What the user wants

**A. Best build page.** Pick a weapon and get the set (armor + driftstone skills) that deals the most damage.
- Data and formulas come from <https://mhn.quest>. All weapons, armor, skills and driftstones, in a database that is updated when new ones come out.
- A fight lasts 75 seconds; report the most damage the set can do in that time. Perfect play: the best move is always used and the special is pressed whenever it is ready. Skills with a duration are up for a realistic share of the fight, taken from the Compare page of mhn.quest.
- Results for no style, style 1 and style 2, at maximum upgrade and at the player's own upgrade (grade, level, Style Customization level 0–20).
- Speed: under 30 seconds, ideally 5–10, for all weapons and all items. Use a language and algorithm suited to that.

**B. Offer value page.** Like the Season 4 pass breakdown on Reddit: which offers exist, what is in them, what they cost, and what the contents are really worth.

**C. Daily price check.** Every day an agent runs a script that reads the web store and updates the prices and offers. If the script breaks, the agent repairs it with small changes and gets the right prices. The user does not want it fully automatic without an agent, because such scripts break easily. Keep the previous update as history; no longer history is needed.

Everything goes into this repo (static GitHub Pages site, no build step for visitors).

## Done

| File | State |
|---|---|
| `tools/update-db.mjs` | Works, also live. Builds `data/mhn.json`, validates it, refuses a broken or shrunken result, prints what is new. A second run says "No changes." |
| `tools/read-literals.mjs` | Reads the data out of the site's JavaScript as text (acorn, literals only). The downloaded code is never executed; keep it that way. |
| `tools/combos.mjs` | Turns the motion tables into combos per weapon type and style. |
| `data/mhn.json` | 828 weapons, 400 armor pieces, 156 skills, 31 driftstones, 73 monsters. |
| `data/effects.json` | Hand-written: what each damage skill does per level. New damage skills need a line here; the updater lists the ones it does not know. |
| `value.html`, `assets/value.js`, `assets/value-text.js`, `assets/value.css`, `data/offers.json`, `data/shop-prices.json`, `tools/value.test.mjs` | The page works; checked in Chromium only. It looks like the user's spreadsheets on purpose. See B. |
| `assets/site.css`, `assets/site.js` | The header every page repeats: site name (Monster Hunter Now Helper), currency and language, menu, community line. See "Shared header". `build.html` adds its "Best build" link to the menu of all three pages. |
| `tools/update-offers.mjs`, `tools/store-offers.mjs`, `data/item-values.json` | Read the store and write `data/offers.json`. Works, also live. Behind an HTTPS proxy: `NODE_USE_ENV_PROXY=1 node update-offers.mjs`. |
| `docs/research/` | Numbers collected for B; see B for how far each can be trusted. |

Run the updater from `tools/`: `npm install`, then `node update-db.mjs`. Behind an HTTPS proxy: `NODE_USE_ENV_PROXY=1 node update-db.mjs`.

### Shared header

A new page copies the header from `value.html` and loads `assets/site.css` and `<script type="module" src="assets/site.js">`.

- `site.js` puts the currency (USD, EUR, JPY) and language (English, Japanese) controls into `#siteSettings`, remembers both for all pages, and exports `settings` with `lang` and `currency`.
- Text in the HTML gets its Japanese version from `data-ja`, or `data-ja-label` for an `aria-label`. Text a script writes is redrawn by the page on the document's `site-settings` event.
- The Japanese page texts were written by Claude and nobody who speaks Japanese has checked them. Names of items and offers are the store's own.

## Not started

- The optimizer engine, `build.html`, its worker, and tests.
- Navigation links on `index.html`, README changes, a scheduled refresh of `data/mhn.json`.

Cloud sessions need these hosts allowed: `mhn.quest`, `store.monsterhunternow.com`, `monsterhunternow.com`, `scopelyexplore.helpshift.com`. The user has a cloud environment named `hunter-time-calculator` with exactly these.

## A. Optimizer notes

### Damage formula (from mhn.quest, for one set)

`z` weapon attack, `ke` weapon element, both including Style Customization. `w` is the uptime from `uptime` in `mhn.json` (the weapon type's own value if there is one, else `weight`, in %).

- `ATK = floor((z*(1+x)+Z)*(1+ve))`, `ELE = floor(ke*(1+sl)+te)`. Both are multiplied by `(1+Q)*(1+ot)`. ELE is then multiplied by the monster's weakness % (0 if it is not weak to the element, 100% with no target).
- `x`: `atkBase` skills. `Z`: `atk`. `ve`: `atkAll`. `te`: `ele`, `eleHp * HP` (HP = 100 + Health Boost), `eleAtk * z`. `sl`: `elePct`. `Q`: additive damage bonuses. `ot`: Focus, and for bowguns the gain from faster recoil and reload.
- Skills with `need` count only when the base skill is at level 5.
- Critical hits: bonus `B = 0.25 + critDmg`. Affinity `R` is the weapon's plus Critical Eye, Weakness Exploit (up 85%), Latent Power (by uptime), Bleeding Edge, minus Raw Power and Ferocity. Average over Weakness Exploit on/off and Latent on/off, capping `R` at 1 in each state.
  - `R >= 0`: `I += R*B`, and with Critical Element `F += R*(1+B)*P`.
  - `R < 0`: `I += R*0.25`. With Ferocity: `R*0.25*0.7 + (-R)*S*0.3`.
- `Total = (ATK + ELE)*(1 + I) + ke*(1+sl)*(1+Q)*(1+ot)*F`. The value of status weapons' element is not counted.
- Self-inflicted blights: 泡 Bubbly Dance Lv3, 鬼 Hellfire Cloak, 堅 Bleeding Edge Lv3, 劫 Blood Cloak. Resuscitate and Coalescence take their uptime from `uptime` by the combination of blights.
- Weapon value index is `(grade-1)*5 + level-1`. Style Customization tables are in `sc`; levels 10, 15 and 20 are a choice between attack, element and affinity; level 5 unlocks styles.
- Bowguns: a magazine takes `reload[rel] + n*recoil[rec]` frames at 60 fps. Recoil/reload skills: with effect level `e` (0 = no change), new step = `s[[10,9,7,4,0][step] + e]` with `s = [4,4,4,4,3,3,3,2,2,1,0,0,0,0]`. Heavy bowgun exception: step 2 with `e = 3` gives 1 for cluster, sticky and pierce, wyvern with 2+ shots, spread with 7+, and slicing (reload only).

### Fight model

mhn.quest has **no animation times for melee weapons**, only recoil and reload for bowguns. So the pace is an estimate and the page must say so.

- Reference: 3600 motion values (MV) in 75 s including two specials of about 360. The site's own uptimes fit this (Fighting Spirit 53% = two 20 s windows; Special Boost 20%). With 5 s per special (assumption; try 3 and 7) that leaves about 44.3 MV/s for combos.
- The best sustained no-style combo of each type is set to 44.3 MV/s, which fixes the length of a beat (`n`) for that type. Raw MV per beat makes some styles look 2–2.5 times stronger (lance, long sword), which is not believable. Suggested: `rate = 44.3 * sqrt((mv/n) / (best no-style mv/n))`. This is a judgement call; label it as an estimate.
- Hammer Water Strike counts each spin as a beat, which is far too slow. About four spins per beat is closer.
- Counter combos (`counter: true`) are used a limited number of times, 5 by default, editable. The Special Gauge holds 230.
- Specials per fight: `(1+f)*(Nc*sp_c + g*(75 - Nc*t_c)) / (230 + (1+f)*g*t_sp)`, where `f` is the gauge bonus and `g` the gauge per second of the sustained combo. Nergigante Avidity stops attacks from filling the gauge.
- Take the share of aerial, charged, artillery and special damage from the rotation itself, for the skills that need it (`dmgAir`, `dmgChg`, `elePctChg`, `dmgArt`, `dmgSp`). Use mhn.quest's uptimes for everything else.
- Stances to try: health full (Peak Performance and Vital skills on), after a hit (Resentment on, Peak off), low health (Heroics and Resentment on). Evading or standing: Headstrong only when standing; Dauntless and Offensive Dodger only when evading; Reckless rules out perfect evades.
- Candidates for `effects.json`: Aggressive Dodger, Steadfast Offense, Evasive and Guard Concentration, Shared Sword (with a "group hunt" switch), Amatsu Stormblade (200 MV per special). Whatever is left out must be listed on the page.

### Algorithm

Rust compiled to WebAssembly, run in Web Workers, with the built `.wasm` committed. No crates are needed. For each weapon:

1. Keep relevant skills only and drop armor pieces that another piece of the same part beats (its slots may stand in for missing smeltable levels).
2. Find a strong set with a multi-start local search that swaps one or two parts and refills the slots.
3. Prove it with branch and bound. Bound the logarithm of the score with a function that is additive per skill (tangent at the best set found), then relax "level = sum over pieces" with one multiplier per skill. After that a node costs a few table lookups. Watch the bound for Raw Power, Ferocity, Attack Efficacy and Critical Element, where simple estimates are loose.
4. Try the choices at Style Customization 10/15/20, the stances and the best few combos, sharing the best score so far.

Tests to write: the engine against a separate plain JavaScript version of the formula, and the search against brute force on small random subsets. Measure the speed for all weapons before promising it.

### Page

Match `index.html`: gradient `#1a472a → #2d5a3d → #8b4513`, parchment cards `#f5f3e8` with a 3px `#8b6914` border, radius 12px, green headings. Navigation on every page: "Health timer" `index.html`, "Best build" `build.html`, "Offer value" `value.html`. Choices: weapon type, weapon, grade and level, Style Customization level, style, target monster, armor grade, whether to include mysterious driftstones, items to leave out. Also a ranking of all weapons and a catalogue. Credit mhn.quest.

### Oddities in the source

- mhn.quest lists no style unlock for lance, charge blade and switch axe although it has their style moves. Warn, do not block.
- Bazelgeuse element at grade 5 level 2 and the Winter 26 sword & shield attack at grade 4 level 4 drop below the level before. These look like typos; they are kept and flagged with `suspect`.
- Weapons with `partial: true` have no published element values yet.

## B. Offers

**Web store** (`https://store.monsterhunternow.com/`): `robots.txt` allows reading it. The page holds its whole catalogue as JSON in `<script id="__NEXT_DATA__">`:

- `props.pageProps.catalog.webstoreCategories[]` with `category` and `items[]`. `HIDDEN` holds prize wheel rewards that are not for sale; leave it out.
- Item: `skuId`; `price[]` with `priceE6` (divide by 1,000,000), `currency` and `priceMetaData.discountPercentage`; `bundledCurrency[]` with gems in `quantity`, `webstoreBonus` being the part of them that is a bonus; `bundledItem[]` with `itemId` and `quantity` (`SKU_BUNDLE_GEM` is gems); `webstoreLimitInfo.startTimeMs/endTimeMs` (0 = no date); `metadata` key `FRONTEND_PURCHASE_LIMIT` (0 = no limit); `subscriptionContentCategories` for passes.
- Names: the English texts in `props.pageProps._nextI18Next.initialI18nStore.en.common`, at `localizationNameKey` and `sku.name.<itemId>`. Keys contain dots themselves, so try the longest match first.
- Currency follows the reader's country (`userCountryByIp`). Cloud sessions are in the US and get USD. The user is in Greece and pays EUR, so the data stays in USD. Do not fake a location, and do not use exchange rates: the page turns a US price into the App Store price of the same tier, from `data/shop-prices.json`.
- Japanese names come from `https://store.monsterhunternow.com/ja`, which has the same layout.

`docs/research/`:

- `official-gem-values.json`: read directly from two official help pages. What the game says one unit of each item is worth in gems, plus the gem price of gathering materials. **Use this for item values.**
- `store-2026-12-25.json`: read directly from the store, 53 entries. This is the first snapshot, usable as "previous".
- `reddit-s4.json`: gem prices per item and the contents of the Season 4 pass (December 2024), typed over from the tables the user pasted. Some prices have changed since (Paintball 180, now 90; Wander Droplet 280, now 100). Reddit blocks automated reading; ask the user to paste any further post.
- `prices-unverified.json` and `items-unverified.json`: from search summaries, not from the pages themselves. Check before publishing any of it.

No gem value was found for refining parts (the store sells 10 for $14.99), Wyvern Gem Shards, driftstones, layered gear, or the contents of recent season passes. Leave these as "not valued" rather than guessing.

The larger gem amounts of the regular packs (2,470, 4,950, 8,250, 16,500) are for the first purchase only, says the help page `2381-how-to-get-gems`.

**The page** reads `data/offers.json`: `{updated, checked, country, gemPacks[], items[], offers[]}`. The script writes it; do not edit it by hand. Item values come from the hand-written `data/item-values.json`.

- `gemPacks`: `{id, name, gems, bonus, price, currency, where: "app"|"web", source, asOf}`. `gems` must **exclude** `bonus`, the page adds them. The store's `quantity` includes the bonus, so subtract `webstoreBonus`.
- All three lists have `nameJa`. Without the Japanese page the script keeps the names it has.
- `firstPurchaseGems` on a pack: how many of its gems come with the first purchase only. `dailyGems` on a pass: how many are claimed day by day.
- `items`: `{id, name, gemsPerUnit or null, source, asOf, note}`. `offers`: `{id, name, price: {gems} or {money, currency}, contents: [{item, qty}], source, asOf}`.
- `node --test tools/value.test.mjs` also checks this file: unknown item ids, unusable packs, and a missing `source` or `asOf` fail.
- Gems inside a bundle need an item of their own worth 1 gem each. Packs and offers may also have `limit`, `from` and `to`; the page hides what has ended.
- Passes: `bundledCurrency` is only what is paid at once. The 30-day total is in the pass text ("A total of 2000 Gems can be obtained..."), and the web store bonus comes on top as `SKU_BUNDLE_GEM`. If the text stops matching, the script leaves the total blank and warns. `SKU_STROLLING_BALL` is a Wander Orb, although `sku.name` calls it Wander Droplet.
- Regular gem packs: the tag `CURRENCY_TYPE_GEM_FIRST_PURCHASE_BONUS` says how many gems come with the first purchase only. What a repeat purchase gives is not clear: the tag suggests 1,620 for $14.99, while help page `2381` says the web store and the app then give the same amount.

`data/shop-prices.json` is written by hand; the script never touches it:

- `tiers`: one US price and what the App Store charges for it in euro and yen, read from the listings in `sources`. A price without a tier is estimated from the nearest one and shown with ≈. To replace an estimate, add the tier once it can be read somewhere.
- `appPacks` and `appPasses`: the gems sold in the app, and in `web` the id of the web store entry with the same price. An entry the store no longer has is skipped.
- The app's own bundles are not published anywhere readable, so the "In the app" view lists only the passes and gem packs.

**Values.** Each offer is valued at two prices per gem: low is the Prime Hunter Pass, high the regular 3,000 gem pack in the app. "Yes" beats the low one, "Depends" only the high one, "No" neither.

## C. Daily check

Suggested shape:

<<<<<<< HEAD
- `tools/update-offers.mjs` (written; `--dry-run` shows the changes, `--accept-large-changes` overrides the checks for mass changes, exit code 2 means "written, but read the Check: lines"): reads the store, writes `data/offers.json`, and first moves the old content to `data/offers.previous.json`, but only when something changed. It must stop with a clear message and leave the files alone when the structure is not recognised, a price is missing or zero, there are fewer than about 10 offers for sale, or most prices changed at once.
- `.github/workflows/update-offers.yml` runs the script every night without AI and pushes the offer files to `main` (`tools/publish-offers.sh`). Any exit code but 0, or a failing test, publishes nothing and opens an issue labelled `offers-script` (`tools/report-offers.sh`). This is the user's own design.
- `.claude/skills/update-offers/SKILL.md`: the agent's instructions. Every morning it reads those issues, repairs the script, sends a pull request, and starts the workflow on the pull request's branch, which publishes only the offer files. When the page is confirmed right, the agent merges its own repair; the user asked for this so that nothing waits for them.
- The daily scheduled task that starts the agent lives in the user's Claude project, not in this repository.
=======
- `tools/update-offers.mjs` (written; `--dry-run` shows the changes, `--from` and `--from-ja` read saved copies of the English and Japanese page, `--accept-large-changes` overrides the checks for mass changes, exit code 2 means "written, but read the Check: lines"): reads the store, writes `data/offers.json`, and first moves the old content to `data/offers.previous.json`, but only when something changed. It must stop with a clear message and leave the files alone when the structure is not recognised, a price is missing or zero, there are fewer than about 10 offers for sale, or most prices changed at once.
- Instructions for the agent in the repo (for example `.claude/skills/update-offers/SKILL.md`): run the script, compare with the previous file, open the store page to check two or three prices, repair the script with the smallest change if it fails, run the tests, commit. Never type in or guess a price. If the page has changed so much that the right price is unclear, leave the data as it is and tell the user.
- A daily scheduled task that starts a fresh session with those instructions, in the environment named above. Ask the user whether it may push straight to `main` or should open a pull request.
>>>>>>> origin/claude/project-thread-qpzs9p
