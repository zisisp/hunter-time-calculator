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
- `partTimeSkills` returns `never` when a skill does nothing here: `roar`, `health`, or the status the monster is immune to. What the hunter set on the page comes before `effects.json`, which comes before the site's value.
- `buildContext` keeps Reckless in the list even when its damage is set to 0%, because it still rules out perfect evades.
- More affinity is not always better (it works against Critical Ferocity), and neither is a faster gauge (a special can be slower than the combo it replaces). These sums must never count towards one piece beating another. `engine/src/model.rs` has the same list.
- The site lists no uptime for some combinations of blights; the best part of the combination is used as a safe floor.
- `buildContext` takes `exclude` as a Set of `"part:set"`, `skillsOut` as a Set of skill ids, `want` as a Map from skill id to level, and `uptime` by skill key in %. `keepAll` keeps the pieces that others beat and is only for tests.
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
- `delete choice.stones` removes what an earlier version of the page saved.
- After each redraw the controls are new elements, so the focus is put back by hand.
- Text reaches the page through `textContent` only.
- `combobox(input, { items, pick, none })`: items are `{ value, text, also, group }`, where `also` is another name to search in and `group` a heading shown while nothing is typed. Call `show(text)` only for a field that keeps its choice.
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
- Shells and the Wyrmstake Cannon must be reloaded, and element discharges spend phials, so a cycle includes the reload and the filling.
- Charge blade, axe boost: every swing adds the follow-up hits, with the lower count. How long the boost lasts is not in the tables.
- Switch axe: the morph sweep ends in sword mode, so it opens the sword combo instead of repeating.
- Lance style 1: the five-step chain counts as 7 beats, because it is the same chain with one more thrust.
- Long sword: the sheathe only charges on a successful evade, so those chains are counters.
- Hunting horn: four echoes follow the special; the weakest one is counted.
- Hammer: the big bangs only follow an upswing. The Water Strike spin combos start from the third charge level.
- Bow combos are kept per arrow, because the arrow at each charge level belongs to the weapon. Pierce and radial hits are listed as a falloff; the first line is used for pierce and wyvern ammo, as the site does for pierce.

## Other tools

- `node tools/weapon-facts.mjs <type> [set name]` prints what the database knows; without a type it lists the types. The weapon experts read it instead of carrying numbers, so they stay right after an update. Effects that follow what the hunter does are weighed by the moves, not by the listed uptime.
- `tools/publish-offers.sh` commits only the two offer files on top of `main`, whatever branch it runs from.
- `node .claude/skills/update-offers/store-text.cjs [word]` prints the store's visible text and needs Playwright.
- `tools/build.test.mjs` compares the engine with the plain formula and its search with trying everything. It adds affinity beyond the game's own 50% to force every branch.
