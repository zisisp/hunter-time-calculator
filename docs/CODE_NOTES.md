# Code notes

The code has no comments (see `CLAUDE.md`). This file holds what someone must know before changing it and cannot see in the code. What the product does, the formulas and the data sources are in `HANDOFF.md`. Keep a note short, name the function, and delete it when it stops being true.

## Files that must change together

- The order of the sums: `SUMS` in `assets/build-model.js` and the constants in `engine/src/model.rs`.
- `packContext`, `packWeapon` and the reading of the answer in `assets/build-model.js` with the readers in `engine/src/model.rs` and `engine/src/lib.rs`. Everything crosses as f64.
- `evaluate` in `assets/build-model.js` is the readable version of `Weapon::damage` in `engine/src/model.rs`. `tools/build.test.mjs` compares them on random sets.
- `engine/build.sh` rebuilds `assets/engine.wasm`. It needs `rustup target add wasm32-unknown-unknown`.
- Colors: the tokens in `assets/site.css` and `DESIGN.md`. `assets/theme.js` only picks which set is used.

## Best build: the model (`assets/build-model.js`)

- It has no page access, because the worker, the page and the tests all use it.
- `GAUGE` is the points in a full Special Gauge. `LASTS` is the seconds Elemental Release stays after each special; its listed value assumes about two specials, so fewer specials give it less of the hunt, unless the hunter set a share.
- `ATTACKS` and `POWER` are estimates: monster attacks that could be guarded in a hunt, and their strength when no monster is chosen.
- `calculation` in `assets/build-calculation.js` turns `used`, the inner numbers of `evaluate`, into steps whose rows add up to each total. A new sum in `SUMS` needs a row there, or a place in `INDIRECT` when it works through another number; `tools/build-calculation.test.mjs` fails when a skill changes the damage and is not shown. It returns null without `used`, and the page leaves the row out without `calculation`, because a browser can mix old and new scripts for ten minutes.
- In a rotation, `mv` and `rate` already include the monster's weakest part; `listedMv` and `listedRate` are the published motion values without it. The calculation shows the two apart (Zed asked on 2027-01-02, after taking 435 for a wrong motion value of the lance's 311). A combo that mixes hits and explosions shows its average factor.
- `partTimeSkills` returns `never` when a skill does nothing here: `roar`, `health`, or the status the monster is immune to. What the hunter set on the page comes before `effects.json`, which comes before the site's value.
- `buildContext` keeps Reckless in the list even when its damage is set to 0%, because it still rules out perfect evades.
- More affinity is not always better (it works against Critical Ferocity), and neither is a faster gauge (a special can be slower than the combo it replaces). These sums must never count towards one piece beating another. `engine/src/model.rs` has the same list.
- The site lists no uptime for some combinations of blights; the best part of the combination is used as a safe floor.
- `buildContext` takes `exclude` as a Set of `"part:set"`, `skillsOut` as a Set of skill ids, `want` as a Map from skill id to level, and `uptime` by skill key in %. `keepAll` keeps the pieces that others beat and is only for tests.
- `cat` in a rotation holds the motion values per kind, in the order of `shares`; `shells` is all, aerial, charged, last; `opener` is the first hit as motion values and as a shell. `NO_COUNTER`, `packWeapon` and the reader in `engine/src/model.rs` must have the same lengths.
- `keep` must compare everything a skill can work on, or a combo that is only better with that skill disappears.
- Older combos, such as those in `tools/controls.json`, lack the newer fields, so they are read with a default.
- In a rotation, rates are per second. A style that only adds a counter keeps the combos of no style.

## Best build: the engine (`assets/build-engine.js`, `engine/src`)

- `effort` 0 is for rankings: fast, and its answer depends on the weapons solved before. `effort` 1 is for one weapon and depends on nothing earlier. Higher numbers do that many times the work.
- `gap` is always null, because the search proves nothing. `hits` of `runs` independent runs ended at the same damage: evidence only.
- An answer is: damage, stance, values, rotation, five pieces, number of stones, the stones. `solve` adds hits and runs; `list` returns several in a row. 0 numbers means that nothing can be worn.
- The input buffer is also where the answer is written. Each worker has its own instance, so the global state is single-threaded.
- `ROOM` and `LOG` must stay powers of two: indexes are masked so that none can be out of bounds. Unused rows of an effect add 0 to `SPARE`, which avoids branches.
- A skill's `need` is -1 for none and -2 if it can never be met.
- The search keeps small losses now and then, because some skills only pay off together, such as an advanced skill that needs its base at level 5. Many short runs beat one long run, and agreement between runs started from nothing is the stopping rule.
- The cost of a missing wanted level starts small and grows during a run. `HARD` applies everywhere else, so that a set without missing levels always beats one with.
- The random generator has a fixed seed: the same problem gives the same answer.
- Changes are made in place and taken back from a log; `refresh` works everything out again from the levels, without the rounding that many small changes leave.
- After a run, every single swap is tried until none helps, then stones that add nothing are removed and the easiest stance with the same damage is named.
- In the list of builds, more sets than asked for are kept while searching, because a weaker one can connect two good ones. A set that was rejected is not marked as seen: reached from another set, with other stones, it may be better.

## Best build: the page (`assets/build.js`, `build-worker.js`, `combobox.js`)

- Worker messages. In: `{id, index, options, effort}`, or with `count` for the best builds of one style. Out: `{id, index, results}` with a summary per style, or `{id, error}`. A failed download is reported with the first question.
- The first worker answers for the chosen weapon; all of them share a ranking.
- `choice.weapon` is `"type:set"`, `choice.from` the monster open in the picker, `choice.exclude` holds `"part:set"` or `"weapon:type:set"`.
- The address is `#type:set`, and a shared link adds `?` and the choices that differ from `DEFAULTS` (`sharedChoices`, `choicesFrom`). Skills go by their official `kind`, because their order in the data changes. What a link says passes through `tidy`, like saved choices. While `visiting` is not null, `save` writes to the address and never to the visitor's own saved choices.
- `choice.armorGrade` 0 means the same grade as the weapon. `read` turns a saved 10 and 10, the old default, into 0, unless `armorCanFollow` shows that it was saved after this choice existed.
- `COVERED` lists the monsters that take dragon only while covered. See `HANDOFF.md`, "Dragon against Kirin and Namielle".
- `moves.html#type/<address of the build>` lets the moves page go back to the same build.
- `delete choice.stones` removes what an earlier version of the page saved.
- After each redraw the controls are new elements, so the focus is put back by hand. Not for a combobox: the focus would open its list again.
- Text reaches the page through `textContent` only.
- `combobox(input, { items, pick, none })`: items are `{ value, text, also, group }`, where `also` is another name to search in and `group` a heading shown while nothing is typed. Call `show(text)` only for a field that keeps its choice; the item with that text is marked when the list opens. A typed number puts that exact number first, so that 1 is not 10. The field needs a parent of its own, and not a `<label>`, because a click in the list would then open it again.
- In the combobox, `blur` after a choice puts the phone's keyboard away, the mouse press is cancelled so that the field keeps the focus, and Esc is cancelled so that it does not close the sheet around it.
- The Japanese in `build-text.js` has not been checked by a Japanese speaker.

## Health timer (`assets/timer.js`, `timer.css`)

- The lowest health the game shows is 1, but recovery starts from 0, so an entered 1 counts as 0.
- A finger that moves less than `SLOP` pixels is a tap. The click that follows a drag must not press the button under the finger.
- Enter in a field closes the sheet and is cancelled, or the same key would press the button that gets the focus back.
- `countEventOnce` is called with `?.` because an ad blocker can stop `visit-counter.js`.
- When storage or copying is blocked the page carries on: the default is kept, or the code is selected to copy by hand.
- `--drop` is how far the handle is from the bottom; it hangs below the level so that it never covers a time.

## Colors and visits (`assets/theme.js`, `visit-counter.js`)

- `theme.js` is loaded in the `<head>` of every page and not as a module, so that the wrong colors never flash.
- `visit-counter.js` uses GoatCounter: no cookies, no personal data, only a flag in the browser that it was counted. Add the script to a page to count it. An element with `id="visitorCount"` and `hidden` shows the number of unique visitors in its `data-count` element.
- `goatCounterCode` is the first part of the dashboard address; empty turns counting off.
- One `new-visitor` event is sent the first time a browser opens the site, because GoatCounter's own visits start again after 8 hours. Without storage nobody is counted, since a returning visitor could not be recognised.
- The number needs "Allow adding visitor counts on your website" in the GoatCounter settings and can be up to 4 hours old. If it is unavailable, nothing is shown.
- The path includes the host, so that Vercel and GitHub Pages are listed separately. Events from before the script has loaded are sent when it loads.

## Combos (`tools/combos.mjs`)

- A hit in the source tables is `[mv, type, spGain, stun, count, aerial, gauge, partBreak, artillery, charged]`.
- Holding a button counts as a second beat, and every further charge level as one more.
- The first pass reads definitions: a move is spelled out once and then referred to by name.
- Chains that the tables only describe as separate moves are written by hand, with every number from the tables. If the source renames a move, the listed chains are used instead.
- `artAir` and `artChg` are the aerial and charged part of the artillery hits, kept for the gunlance only, whose artillery does fixed damage.
- mhn.quest lists the Wyrmstake after a Blast Dash move without its explosion. It is added, because the game calls them exploding stakes; nobody has counted the hits after a Blast Dash.
- Gunlance: `shellBoost`, `thrustBoost` and `extraShells` are the buffs of a style. They raise the damage and not the time, so they are not part of `mv`. mhn.quest lists the normal and the stronger Erupting Cannon one after the other, but only one is fired.
- Shells and the Wyrmstake Cannon must be reloaded, and element discharges spend phials, so a cycle includes the reload and the filling.
- Charge blade, axe boost: every swing adds the follow-up hits, with the lower count. How long the boost lasts is not in the tables.
- Switch axe: the morph sweep ends in sword mode, so it opens the sword combo instead of repeating.
- Lance style 1: the five-step chain counts as 7 beats, because it is the same chain with one more thrust.
- Long sword: the sheathe only charges on a successful evade, so those chains are counters.
- Hunting horn: four echoes follow the special; the weakest one is counted.
- Hammer: the big bangs only follow an upswing. The Water Strike spin combos start from the third charge level.
- Bow combos are kept per arrow, because the arrow at each charge level belongs to the weapon. Pierce and radial hits are listed as a falloff; the first line is used for pierce and wyvern ammo, as the site does for pierce.

## Offers page (`assets/value.js`)

- The first half is arithmetic without page access, tested by `tools/value.test.mjs`; the second half draws. Text from data files or typed by the visitor reaches the page only through `textContent`, input values or a checked http(s) link.
- "1,250" is 1250 to some people and 1.25 to others, so `parseAmount` refuses to guess: `value` is null and `error` is a key of `TEXT`.
- Shops use price tiers, not exchange rates, so a US price becomes the price of the same tier. Without one, the ratio of the nearest tier gives an estimate.
- When an offer is added up, `gems` is null if nothing in it has a value, and a minimum if something has none. A price in gems is worth it when the contents are worth at least as many gems.
- A price typed by hand is cleared when the currency changes, because it was typed in the old one. Saved values of items that no longer exist are dropped.
- In `value-text.js`, `{name}` is filled in by the page.

## Shared parts (`assets/site.js`, `site.css`, `icons/icons.svg`)

- The first guess of the currency uses the timezone, which says more about someone's money than the language. Saved choices win as long as the site still has them.
- `settings.theme` is missing until the visitor has chosen one; until then it is Snow.
- A button with `data-sheet="id"` opens that `<dialog>`. Icons are used as `<svg class="icon"><use href="assets/icons/icons.svg#timer"/></svg>` and are hidden from screen readers, because the text beside them says the same.
- The colors of Snow are the game's own, and it is drawn like the game's equipment screens: `--rail` is the double line around the tabs and `--parchment` the top of the page.

## Store script (`tools/store-offers.mjs`, `update-offers.mjs`)

- `store-offers.mjs` has no network or disk access, so every step can be tested on saved text. Each function throws a `StoreError` rather than guess a price.
- Text keys, and the keys above them, can contain dots, so the longest match is tried first. 0 and a missing time both mean "no date". `metadata` is an object or a list of `{key, value}`.
- An id made up for a new item must never pick up the value of a hand-written one.
- The order in the store and the day of reading do not count as a change. Another currency means that the store saw another country, which is never a price change.
- A problem with the Japanese names must not hold back the prices, so it only prints a note.
- Files are written beside the target and renamed, so a crash never leaves half a file. One record per line keeps the daily diff readable. When only the day of the check moves on, the previous version stays as it was.
- Options: `--from`, `--from-ja`, `--as-of <YYYY-MM-DD>` for a saved page, `--accept-large-changes`, `--dry-run`, `--notice-only`. Exit code 0 is fine, 1 is nothing written, 2 is written but read the `Check:` lines.
- Offers come and go every week, so no test may name a certain offer of the live files.

## Workflows

- `tools/read-literals.mjs` reads downloaded JavaScript as text and never runs it. With `all`, it returns every plain value at the top level, for tables that are not exported.
- `shell: bash` in a workflow also turns on `pipefail`, so that `tee` does not hide a failure.
- A push made with the workflow's own token does not start a GitHub Pages build, so the workflow asks for one.
- The offers run at 02:17 UTC, because offers start and end at 00:00 UTC.
- A browser keeps scripts for ten minutes, but the offers page always reads fresh data. So for a while after a release an old script meets new data. When the shape of an entry in `data/` changes, give it a new key, which the old script does not know and skips. `appQuestsNow` became `appQuests` after such a change broke the page on 2027-01-02.
- `No comments in code` (`.github/workflows/no-comments.yml`, `tools/comments/`) fails a pull request that adds a comment. It compares the changed files with the base, so an old comment does not stop an unrelated change. The job name is the name of the required check on `main`: change both together.
- Its tests are in a folder of their own, because they need `acorn` and the nightly offer run tests `tools/*.test.mjs` without installing anything.
- `main` accepts only commits that passed that check, also from the nightly workflows. `tools/push-to-main.sh` therefore refuses anything but JSON in `data/`, puts the commit on a temporary branch, marks it as passed and then pushes it to `main`. A workflow that uses it needs `contents: write`, `statuses: write` and `GH_TOKEN`.

- `End-to-end tests` (`.github/workflows/e2e.yml`, `e2e/`) runs on pull requests only, so the nightly workflows, which push to `main` directly, do not wait for it: `tools/push-to-main.sh` marks it as passed there, so that it can be a required check on `main`. Change the job name in both places. `e2e/README.md` says how to write a test.

## Other tools

- `node tools/weapon-facts.mjs <type> [set name]` prints what the database knows; without a type it lists the types. The weapon experts read it instead of carrying numbers, so they stay right after an update. Effects that follow what the hunter does are weighed by the moves, not by the listed uptime.
- `tools/publish-offers.sh` commits only the two offer files on top of `main`, whatever branch it runs from.
- `node .claude/skills/update-offers/store-text.cjs [word]` prints the store's visible text and needs Playwright.
- `tools/build.test.mjs` compares the engine with the plain formula and its search with trying everything. It adds affinity beyond the game's own 50% to force every branch.
