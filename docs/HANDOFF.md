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
| `tools/update-db.mjs`, `tools/official-data.mjs` | Works, also live, every night. Builds `data/mhn.json` from mhn.quest with the official site's numbers on top, validates it, refuses a broken or shrunken result, prints what is new. A second run says "No changes." See D. |
| `tools/check-game-data.mjs`, `tools/game-news.mjs`, `tools/skills-reviewed.json` | What the nightly update cannot settle by itself. See D. |
| `tools/read-literals.mjs` | Reads the data out of the site's JavaScript as text (acorn, literals only). The downloaded code is never executed; keep it that way. |
| `tools/combos.mjs` | Turns the motion tables into combos per weapon type and style. |
| `data/mhn.json` | 828 weapons, 400 armor pieces, 156 skills, 31 driftstones, 73 monsters. |
| `data/effects.json` | Hand-written: what each damage skill does per level. New damage skills need a line here; the nightly check fails until they are there. |
| `value.html`, `assets/value.js`, `assets/value-text.js`, `assets/value.css`, `data/offers.json`, `data/shop-prices.json`, `tools/value.test.mjs` | The page works; checked in Chromium only. It was made to look like the user's spreadsheets; since 2026-12-28 it follows `DESIGN.md`, which the user chose. See B. |
| `assets/site.css`, `assets/site.js` | The look of every page (`DESIGN.md`) and what they share: menu, currency and language, sheets, icons, community line. See "Shared header". `build.html` adds its "Best build" link to the menu of all three pages. |
| `tools/update-offers.mjs`, `tools/store-offers.mjs`, `data/item-values.json` | Read the store and write `data/offers.json`. Works, also live. Behind an HTTPS proxy: `NODE_USE_ENV_PROXY=1 node update-offers.mjs`. |
| `build.html`, `assets/build*.js`, `engine/`, `tools/build.test.mjs` | Best build page. Works; see "As built" in A. |
| `docs/research/` | Numbers collected for B; see B for how far each can be trusted. |

Run the updater from `tools/`: `npm install`, then `node update-db.mjs`. Behind an HTTPS proxy: `NODE_USE_ENV_PROXY=1 node update-db.mjs`.

### Shared header

A new page copies the header from `value.html` and loads `assets/site.css` and `<script type="module" src="assets/site.js">`.

- `site.js` puts the language button (English, Japanese) and the currency menu (USD, EUR, JPY) in `#siteSettings`, and the dark colors button in `.page-foot`, on every page. It remembers all three for all pages, and exports `settings` with `lang` and `currency`.
- Text in the HTML gets its Japanese version from `data-ja`, or `data-ja-label` for an `aria-label`. Text a script writes is redrawn by the page on the document's `site-settings` event.
- The Japanese page texts were written by Claude and nobody who speaks Japanese has checked them. Names of items and offers are the store's own.

## Not started

- README changes.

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

- Gunlance artillery hits (shells, Burst Fire, charged shells, the Wyrmstake explosion, Erupting Cannon, Wyvern's Fire) do fixed damage: `MV / 100 * fixed[grade]`, from `shelling-coeff` on mhn.quest, kept in `combos.gunlance.fixed`. Wyvern's Fire gets 5% more from grade 6 and 10% more from grade 8. Attack, element, affinity and the hit zone do nothing for them; `Q`, Artillery, aerial, charged and special bonuses do. The numbers in a player's video (note.com/sgs_ripple/n/nb56afcf5015f: 1739, 4161 and 4490 with a grade 10 long gunlance) fit this table exactly, all with the same +65%.

### Fight model

mhn.quest has **no animation times for melee weapons**, only recoil and reload for bowguns. So the pace is an estimate and the page must say so.

- Reference: 3600 motion values (MV) in 75 s including two specials of about 360. The site's own uptimes fit this (Fighting Spirit 53% = two 20 s windows; Special Boost 20%). With 5 s per special (assumption; try 3 and 7) that leaves about 44.3 MV/s for combos.
- The best sustained no-style combo of each type is set to 44.3 MV/s, which fixes the length of a beat (`n`) for that type. Raw MV per beat makes some styles look 2–2.5 times stronger (lance, long sword), which is not believable. Suggested: `rate = 44.3 * sqrt((mv/n) / (best no-style mv/n))`. This is a judgement call; label it as an estimate.
- Lance: the speed of six combos is measured. The player tsukka hit the training target for one Hellfire Cloak with each combo (note.com/tsukka_mh_lance/n/n377190a31b16). Each damage divided by our motion values gives the same number (37.4), so both the combos and the motion values fit. `LANCE_TIMED` in `tools/combos.mjs` holds the damage; `pace` is the combo's share of the best one without a style. Only the ratios are measured, not seconds.
- The two values of Charged Wide Sweep, 90 and 129, are two charge levels, not two hits. Shield Attack and Shield Thrust are two ways to end a charge, never both. Counting both made the style 15 to 20% too strong before PR 43.
- Lance Boost: each attack guarded with Shield Tackle or Shield Charge gives 30% attack for 15 s, on the spear only (same article; the official help page gives no number). Guards are the counters per hunt, spread evenly, so five give it 83% of the hunt.
- Hammer Water Strike counts each spin as a beat, which is far too slow. About four spins per beat is closer.
- Counter combos (`counter: true`) are used a limited number of times, 5 by default, editable. The Special Gauge holds 230.
- Specials per fight: `(1+f)*(Nc*sp_c + g*(75 - Nc*t_c)) / (230 + (1+f)*g*t_sp)`, where `f` is the gauge bonus and `g` the gauge per second of the sustained combo. Nergigante Avidity stops attacks from filling the gauge.
- Take the share of aerial, charged, artillery and special damage from the rotation itself, for the skills that need it (`dmgAir`, `dmgChg`, `elePctChg`, `dmgArt`, `dmgSp`). Use mhn.quest's uptimes for everything else.
- Stances to try: health full (Peak Performance and Vital skills on), after a hit (Resentment on, Peak off), low health (Heroics and Resentment on). Evading or standing: Headstrong only when standing; Dauntless and Offensive Dodger only when evading; Reckless rules out perfect evades.
- Candidates for `effects.json`: Aggressive Dodger, Steadfast Offense, Evasive and Guard Concentration, Shared Sword (with a "group hunt" switch), Amatsu Stormblade (200 MV per special). Whatever is left out must be listed on the page.

### As built

- `assets/build-model.js` turns the database into skill tables, rotations and weapon values, and holds the readable formula (`evaluate`). `engine/` (Rust, no crates) scores and searches; rebuild `assets/engine.wasm` with `engine/build.sh`. `tools/build.test.mjs` compares the two, and the search with brute force on small cases. `packContext`/`packWeapon` and the readers in `engine/src/model.rs` must change together.
- The search is simulated annealing with many independent runs, not a proof: branch and bound was judged too loose for the time allowed. Single weapon: about 0.3 s. All 828 weapons: about 10 s on the page. When it was measured, ranking results were 0.013% below the best known on average and 2% at worst. A ranking must keep one type and element on one worker, because each search starts from the ones before it.
- Numbers are not rounded inside the formula, unlike the site, so they can differ by a few points.
- Stances: full health, after a hit, or low health; dodging with perfect evades, dodging without, or standing. The page offers full and low health.
- Not counted, and listed on the page with the reason: `notCounted` in `effects.json`, through `skillsLeftOut`. Skills under `defence` are not listed. A new skill that is in neither list and speaks of damage shows as new. Hit zones are not applied.

What the hunter can ask for, all remembered in the browser and passed to `createFinder().find` as options:

- `want: {skill key: level}`: at least that level must be on the set. The engine treats a missing level as a loss of damage that grows during a run and is prohibitive at the end; if none has them all, there is no answer. One-level skills that change how a hunt is played (Lock On, Provoker, Guard Up, Piercing Gaze, Tail Partbreaker, Jump Master) are tick boxes, all others are in a list with their level. Piercing Gaze also asks for Lock On.
- `skillsOut: [skill key]`: no piece and no driftstone with that skill. The weapon's own skill cannot be taken off: the page says so, and "best of all" skips such weapons. `exclude: ["part:set"]` leaves out a piece; the page also keeps `weapon:type:set` there and uses it for "best of all".
- `driftstones: false`: no piece has a driftstone skill. `events: true` also allows Mysterious driftstones; the page offers it only when driftstones are included.
- `ignore: [skill key]`: these skills count for nothing, but gear that has them stays available. The page ignores `SITUATIONAL` (`assets/build-model.js`) until the hunter allows situational skills or asks for one of them. Full or low health is offered only then.
- `uptime: {skill key: %}`: replaces the preset share of the hunt a skill is active. Presets come from mhn.quest per weapon type, with its higher or lower value against elder dragons (`elder` in `uptime`), or from `effects.json`. `partTimeSkills` lists them and says which can never work: Valor on a monster that does not roar, an exploit on a monster immune to the status, Heroics at full health.

The breakdown (`parts` and `moves` in `evaluate`) always adds up to the damage. Status build-up is shown as a number per hit; no source publishes the damage of poison or blast, so it is not in the total.

Each build also has "The calculation", closed until opened (Zed asked for it on 2027-01-02, hidden because few want it). It shows the same total step by step with that build's own numbers: attack, element, motion values, affinity, critical hits, shells, and what each skill adds. `calculation` in `assets/build-calculation.js` makes it from what `evaluate` used, so it cannot differ from the damage. Above the steps it says what the monster takes, and keeps two factors apart: the weakest part (`soft`) and the element (`weak`). Without a monster both are typical, 140% (145% blunt) and 100%. Zed asked for this on 2027-01-02. Elder Dragons take 150% from most elements they are weak to (10 of 16 pairs in mhn.quest's data; only Deviljho does among the others), and that was counted from the start; their weakest parts are not softer than those of other monsters.

Judgement calls, all worth checking against real hunts. The weapon experts asked for most of them:

- Bowguns fire all their ammo types in turn, one magazine of each, because a reload always loads the next type (official help pages faq/2276 and faq/2279; gamewith.jp and game8 say the same). Firing only the best type for the whole hunt would overrate a gun with a weak second type by up to a third. A well-timed evade reloads the same type, so a player who evades a lot does better than this; that is not counted.
- Bowguns fire for 85% of the hunt (`PACE.gunFiring`), times `TYPE_PACE`. A piercing shot counts 78 MV, the first line of its table; mhn.quest's own comparison uses 97.5. Cluster ammo assumes that every blast hits.
- Long sword style 2 needs the red gauge first: 9.5 s of plain combo.
- Focus: 25% uptime for switch axe and none for insect glaive (the site lists no value), because it fills a gauge rather than speeding up attacks.
- Offensive Guard and Steadfast Offense do not count together with perfect evades.
- Feral Demon Mode takes the place of the dual blades special, because the source starts it with the special button. The Awakened Kinsect attack is limited to the number of counters.
- Axe Boost is renewed once every three axe loops. Hammer charge levels take one more beat each. Hunting horn melodies are not modelled.
- Poison and Paralysis Exploit count only on a weapon with that status, or when the option for a teammate is on.
- Gunlance pace: a shell is fixed damage and worth less than a normal hit, so the pace counts its motion values at `combos.gunlance.worth` (0.6: the fixed damage at grade 10 over the median attack plus element of all other weapons, before skills). Counting them in full made every loop too slow, about 19 s for the Burst Fire chain instead of 13 s. Ground Splitter raises shells by 15% for 25 s and Erupting Cannon raises thrusts and slashes by 20% for 15 s and adds a shell to each (official help page faq/2296 and mhn.quest); both are counted as always on in the loops that renew them. In style 2 every Wyrmstake is an Erupting Cannon, and the stronger one only follows a block. Not counted: the extra shell of Artillery 3. Focus speeds up every shell, although the game only promises faster charging.
- Speed of every weapon type and style from real hunts (2027-01-02). Nobody publishes attack speeds, so `TYPE_PACE` in `assets/build-model.js` holds one number for no style, style 1 and style 2 of each type. It multiplies the combo speed, and for bowguns the firing speed. It stands for everything the moves do not tell: pauses, missed hits, and moves nobody has published.
  - Source: 10-star hunts on mhn-leaderboard.pages.dev (14,271, the page `/星10/全属性/beatTime`, closed since 12 November 2026; a new site is announced there but has no address yet) and mhn-community.com (1,090 with a known style). Used: element and no-element weapons, no Heroics, with driftstones, the best time for each player, monster, weapon and style, which leaves 6,498. Left out: poison, paralysis, sleep and blast weapons, because that damage is not in our total.
  - Method: the logarithm of the time is compared with our damage for the same monster, weapon type and style, in a model with an effect for the monster, the player, the player with that weapon, and the monster with that type, so a strong player does not make a weapon look strong. mhn-leaderboard does not name the weapon, so our best weapon of that kind is taken. A style's number is pulled towards its weapon type when it has few hunts. The average over the weapon types stays where it was, so the total is no more certain than before.
  - Check: speeds worked out from one half of the players bring the error on the other half down from 19% to 13%, and much of what is left is the small sample. Element and no-element weapons give nearly the same numbers.
  - Weakest: Awakened Kinsect Attack (32 hunts by about ten players, but faster than every other insect glaive on 27 of 30 monsters; its published moves lack hits, see below), Fleeting Melody (5 hunts, so almost the hunting horn's own number), Perfect Rush (40 hunts by 3 players) and Shield Tackle (92 hunts by 5 players). No style is a little low for all types, because some of those hunts are older and had weaker gear.
  - This replaced 1.2 for the gunlance, which came from mhn-community.com alone, with 11 gunlance players. With far more players it is 0.99, 1.05 and 1.09.
  - To redo it, when the new leaderboard opens or the combos change: predict the damage for every hunt, fit, multiply `TYPE_PACE`, and repeat until nothing moves (two rounds). Never put the players' names in the repository.
- Hits land on the monster's weakest part (Zed, 2027-01-02: the page shows what a weapon can reach). `soft` in `mhn.json` has that hit zone for cutting, blunt and ranged hits: halfway between the weakest part at the start and the weakest part in any later state (broken, enraged), because such a part is soft for only some of the hunt. mhn.quest marks those states with a sign before the part's name; mud and rocks do not count. `softSpots` takes the middle monster when none is chosen: 140, 145 for blunt. mhn.quest marks every hit as cutting, blunt, ranged or blast; `kinds` in the combos of `mhn.json` holds the motion values of each, in that order, and `rotations` multiplies them by the hit zones, so the engine needs no hit zone. A blast ignores the part and counts as 130 (mhn.quest and a player's tests on the official forum, topic 82111): phials of the charge blade and switch axe, sticky, cluster and wyvern ammo. Gunlance shells are fixed damage and stay as mhn.quest lists them. Nobody says which kind the extra hit of Amatsu's set skill is (`spMv`); it counts as cutting. Element is multiplied by it too: mhn.quest lists one hit zone for each kind of hit and none for elements. No test of our own confirms that.
- Check of the total against real health (2027-01-02): mhn.quest lists the 10-star health of 51 monsters (`hp` in its `guide`). Health divided by the time of 3,479 solo hunts on mhn-leaderboard.pages.dev, times 75 s, is 73% of our number for the middle hunt and 108% for the best tenth. Against a hit zone of 100 the middle hunt reached it. The fit of `TYPE_PACE` counts these hit zones too.
- Reflection: ten attacks a hunt that could be guarded, each worth the monster's average attack strength (`power` in `mhn.json`, 36 where the site lists none) plus the skill's own value, and half of them guarded. It counts attack only, without critical hits, times 1.3, because such a blast ignores the hit zone and counts as 130. All of this is an estimate.
- Valor's Special Gauge fill is not counted, only its attack.
- Known and left: Offensive Guard counts on the charge blade's axe-only combo, and Timed Charger on rotations without charged moves (under 0.5%).

### Skills that work on certain moves

Zed asked for these on 2027-01-01. mhn.quest counts none of them in its calculator, so there is nothing to check them against. What each hit does comes from `tools/combos.mjs`, which marks shield, morph, stun, last-shell and first hits.

- Heavy Shield: weapon attack on the blunt hits of sword & shield, lance (Shield Tackle) and gunlance (Blast Dash), as the official forum lists them (community.monsterhunternow.com/t/85971).
- Final Shot: one shell, one phial or one shot for each load. No source says how a burst fire or a discharge with many phials counts, so this is the careful reading.
- Aggressive Dodger: only the first hit after a perfect evade (forum threads 11037, 39327 and 45851). Evades are never missed: as many as the evading counters in the rotation, or `counters` when the combo has no counter of its own. If the special opens with a bigger hit than the combo, evades go to the special first. None when the counter is a block or a parry, or when the hunter stands still.
- Morph Attack Boost: morph attacks only, affinity and damage. Not the discharges that follow.
- Retaliation: parries of long sword, hammer and switch axe (`PARRIES`). The parry of the insect glaive is missing from the moves. Worth weapon attack times (the monster's attack strength plus the skill's value), times 1.3, no critical hits.
- Stunning Impact: (attack + element) times the stun of the hit times the level value, times 1.3, on half of the hits that stun (preset: they must land on the head). Slugger raises it and does nothing else for damage.
- Status skills: how often a weapon triggers its status comes from `ailments` in `effects.json`. A hit builds up in 33% of cases, by the status value times a factor per weapon type; each time needs more. The number of hits follows the mean of the type's `TYPE_PACE`, because a skill's table does not know the style. The first threshold, 4680, was measured once, for poison on a 10-star Great Jagras, and is used for every status and monster: the weakest number here. Blast Exploit adds attack after each blast, up to ten, and raises the chance. Paralytic Surge adds attack and a full gauge for each paralysis; when a teammate causes it, they are assumed to do so as often as with a sword & shield. Rude Awakener makes the first hit on a sleeping monster stronger. Buildup Boost counts on the 33% of hits that build up. Blast damage itself is still not counted.
- Sources: lescarnetsdelawycademie.fr (skills-now, status-now), mhnowcalc.com and the official forum and help pages.
- Searched on 2027-01-01 for players' spreadsheets with attack speeds: none found outside Reddit, which cloud sessions cannot open. Google Sheets can be opened.

### Moves page

`moves.html` and `assets/moves.js`, not in the menu, linked from "How this is worked out". It shows `combos[type].moves` and the combos of `mhn.json`, which the nightly update writes from the same source in the same run, so it cannot differ from the calculator. Seconds are `comboSeconds` of the model and are marked as our estimate. Zed wants mhn.quest named only there, small, at the end.

### Checked against mhn.quest

`tools/controls.json` holds 42 fixed builds, one for each weapon type without a style and with each of its two styles, and 360 single skills. `node tools/record-controls.mjs` drives mhn.quest in a browser, which takes under a minute: for each control it allows only a few skills, lets Auto Optimize find the armor, and reads the damage without a monster and on seven monsters. It also prints whether our search finds armor that is as good. `tools/controls.test.mjs` then works the same builds out with our formula, without needing the site.

- The fixed damage of gunlance shells is checked as well: `shells` in `tools/controls.json` is the table that mhn.quest shows on its Motions page, for every shelling type and grade. Its build calculator leaves shells out.
- mhn.quest gives the damage of a hit of 100 MV. We give a whole hunt, so the test takes our best hunt and divides its damage, without shells and Reflection, by its motion values. It does not know styles: on its side a style changes only the weapon's customization bonuses. Style moves were compared once with its Motions page, apart from the gunlance.
- On 2027-01-01 all 42 controls agreed to within 0.2% on all eight targets, except one sword & shield build with Offensive Guard (4.4% at most). The eight skills that differ are in `differences` with the reason and the range. Our search found armor as good as theirs in 40; the other two are sword & shield, again because of Offensive Guard.
- Not compared: how long a hunt and its moves take, the skills that mhn.quest leaves out (Advanced Artillery, Advanced Special Boost, Concentration, Slicing Ammo Boost, Reflection, Steadfast Offense, Shared Sword, Amatsu Stormblade, and all of "Skills that work on certain moves"), which armor levels give a skill, and its Bowgun Fix, which is switched off for the recording.
- Shares of the hunt, moves, weapon values and weaknesses are stored with the recording, so a nightly data update cannot break the test. Record again after a change to `data/effects.json` or the formula that is meant to change the numbers. Playwright must be installed.

### Page

Two steps on one page. First the picker: monsters (and other gear) on the left, the weapons made from the chosen one on the right, under a heading per element when they have more than one. Or, starting from a weapon: the weapon type and the element, then the monsters that make such a weapon, sorted by the damage of their best build under the current options (Zed asked for the element here on 2027-01-02). The chosen weapon goes in the address (`build.html#lance:a-glav`), so the back button, a reload and a shared link work. Then the builds of that weapon: the player shows 3, 5, 10 or 20. All twenty are searched at once, so changing the number is instant.

The list holds different armor, each with its best driftstone skills, best first (`builds` in `assets/build-engine.js`, `list` in the engine). A piece that another one replaces without loss is not shown. Measured against longer searches, 9 of 380 places in the list were lower than the best known, by at most 0.25%.

Every dropdown of the site, on this page and on the offers page, is a text field that narrows down its list (`assets/combobox.js`). Zed asked for this on 2027-01-01, also for the short lists.

`build.html`, `assets/build.js`, `build-text.js`, `build.css`, `build-worker.js`, `combobox.js`. Choices are remembered in the browser under `mhn-helper:build`. Japanese names come from `data/names-ja.json`, which the updater writes.

The monster you hunt stands next to the weapon, because it changes everything; a cross clears it. What makes every number doubtful, such as an element the monster is not weak to, comes above the builds. Less urgent notes, the number of builds to show and the skills left out by default come below them. "Share" copies an address with every choice; whoever opens it sees that build and keeps their own choices (Zed, 2027-01-02, from a review of the site).

Armor has the grade of the weapon unless another is chosen, and the line above the builds says which armor grade, style level and driftstones are assumed, so that a hunter who is not at the end of the game sees it.

`name` of a weapon is its name in the game at grade 10, from the official weapons page, with the Japanese one in `names-ja.json`. Event weapons are not on that page, so only those in `data/event-weapons.json` have one.

### Dragon against Kirin and Namielle

Checked on 2027-01-02, after a visitor asked. They are the only two monsters where mhn.quest (dragon 100) and the official monster page (not a weakness) disagree. GameWith lists dragon for them "only while covered" in lightning or water, altema says dragon removes that cover, and a player in the official forum (topic 58160) reports from the game's own video that dragon stays at 1.0x on Kirin and fire gets 1.5x. So 100% stays, and the page says that it holds only while the monster is covered. Nobody has published how long that is.

### Oddities in the source

- Every weapon type has two styles. `data/styles.json` holds their names and the official help page of each, by hand. mhn.quest has the moves of nine types. For the insect glaive it has Tetraseal Slash and Awakened Kinsect Attack among the basic moves, and `tools/combos.mjs` moves them to their styles; the hits of the awakened Kinsect are missing, which its high `TYPE_PACE` makes up for. Style 1 is too: its parry and its vaulting loop are not modelled, and its Enhanced Kinsect Spiker stays in style 2, where mhn.quest lists it, although the help page names it under style 1. For the bow, both bowguns and the hunting horn nobody has published numbers (searched on 2027-01-01), so their styles are not counted and the page says so.
- The Winter 26 sword & shield attack at grade 4 level 4 drops below the level before. This looks like a typo; it is kept and flagged with `suspect`. Similar ones on other weapons are gone since the official numbers are used.
- Weapons with `partial: true` have no published element values yet. Since the official site is read, this can only be event gear.
- Weapons with `sc: "unknown"` can be customized, says the official site, but mhn.quest does not list their bonuses yet. They get their styles without the bonuses, and the page says so.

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

**The page** reads `data/offers.json`: `{updated, checked, newestOffers, country, gemPacks[], items[], offers[]}`. The script writes it; do not edit it by hand. Item values come from the hand-written `data/item-values.json`.

- `newestOffers` is the day the newest offer appeared in the store (`newestOffersDay`). It ignores the paintballing ticket, which is replaced every day and therefore changes `updated` every day. The app's date is `appShopAsOf` in `data/shop-prices.json`: **change it by hand whenever the app's offers are read again.** The page shows both dates in the shop switch, and after seven days it says that the app may have newer offers.
- `gemPacks`: `{id, name, gems, bonus, price, currency, where: "app"|"web", source, asOf}`. `gems` must **exclude** `bonus`, the page adds them. The store's `quantity` includes the bonus, so subtract `webstoreBonus`.
- All three lists have `nameJa`. Without the Japanese page the script keeps the names it has.
- `firstPurchaseGems` on a pack: how many of its gems come with the first purchase only. `dailyGems` on a pass: how many are claimed day by day.
- `items`: `{id, name, gemsPerUnit or null, source, asOf, note}`. `offers`: `{id, name, price: {gems} or {money, currency}, contents: [{item, qty}], source, asOf}`.
- `node --test tools/value.test.mjs` also checks this file: unknown item ids, unusable packs, and a missing `source` or `asOf` fail.
- Gems inside a bundle need an item of their own worth 1 gem each. Packs and offers may also have `limit`, `from` and `to`; the page hides what has ended.
- Passes: `bundledCurrency` is only what is paid at once. The 30-day total is in the pass text ("A total of 2000 Gems can be obtained..."), and the web store bonus comes on top as `SKU_BUNDLE_GEM`. If the text stops matching, the script leaves the total blank and warns. `SKU_STROLLING_BALL` is a Wander Orb, although `sku.name` calls it Wander Droplet.
- Regular gem packs: the tag `CURRENCY_TYPE_GEM_FIRST_PURCHASE_BONUS` says how many gems come with the first purchase only. What a repeat purchase gives is not clear: the tag suggests 1,620 for $14.99, while help page `2381` says the web store and the app then give the same amount.

**Premium quests.** The store sells one per monster, at one price. `bundledItem` names only the quest; what it gives is in `gameValues`, as protobuf bytes (`readRewards` in `tools/store-offers.mjs`; field 1 is one reward, with its id in 1, the quantity in 2, the rarity in 3 and the game's icon in 4, such as `00004_18`), and goes to `rewards` in `offers.json`: `{id, name, nameJa, qty, rarity, kind}`, without a rarity for zenny and points. `kind` is the first number of the icon, the shape of the material: `MATERIAL_ICONS` in `assets/value.js` gives each one an icon of ours, and kind 1, which is a mix, goes by the end of the name (`MATERIAL_NAMES`). The rest get a plain chunk. The game says "Rarity 1" to "Rarity 6", and its web store has the colours. The help page of each quest lists the same rewards. The app sells the same quests for gems, now and then; `appQuest` in `data/shop-prices.json` holds its normal and sale price, by hand. Both were announced for Mizutsune and Deviljho, and the normal price was the same in the app on 2027-01-01 (Seregios, Velkhana). The app gives the same materials: compared for Gold Rathian, Deviljho, Stygian Zinogre and Rajang. Riftborne quests give other materials and cost 2,500, so they do not belong there. The sale price has no newer source than March 2026 (`saleAsOf`).

- The game gives no price for monster materials, so the page splits the price equally over the kinds of material, and then over their number. This is an estimate, and the page says so. Zenny and points count as free: at shop prices the 20,000 zenny alone would be worth nearly the whole quest.
- **Cost of one item** in other offers (`splitPrice`): shared by gem value; a single kind of item without a value gets what is left; with two or more, no number is shown.
- **Driftstones and driftgems** are only sold in the app, from time to time, and no official price is published. On 2027-01-01 a driftgem for weapons cost 2,000 gems. They can be picked under "Check another offer". If the web store sells them, "Where each item is cheapest" lists them without any change. That list covers the web store and the app.
- **Outfits** are sold in the app for gems, and neither the news nor the help pages say for how many. "Outfit" can be picked under "Check another offer", and a price in gems is shown in money.

`data/shop-prices.json` is written by hand; the script never touches it:

- `tiers`: one US price and what the App Store charges for it in euro and yen, read from the listings in `sources`. A price without a tier is estimated from the nearest one and shown with ≈. To replace an estimate, add the tier once it can be read somewhere.
- `appPacks` and `appPasses`: the gems sold in the app, and in `web` the id of the web store entry with the same price. An entry the store no longer has is skipped.
- `appOffers`, `looks` (outfits, stickers, tickets) and `appQuests`: the app's own shop, which is published nowhere. The user filmed it on 2027-01-01 and the prices were read from the video. Each entry has an end (`to`) and disappears by itself, so an empty "In the app" view means that a new video is needed. A price in gems is shown in money at the regular gem price. The daily "Today's Recommendations" (3 of 33 packs, new at 03:00 UTC) are left out. A pack's card shows only its first four items, so open the pack before copying it: a second video showed 20 potions more in the Expansion Pack. The price that the shop crosses out is the sum at normal prices, a good check. Each quest in `appQuests` has its own entry with `rewards` like those of the premium quests, and the page shows both in the same way (Zed, 2027-01-02). Seregios and Velkhana were copied from `offers.json`. The app shows only icons for the Riftborne quests: the numbers were read from Coral Pukei-Pukei, and the first four kinds are the same in the other five. The names and icon kinds come from the official page of each monster (`monsterhunternow.com/en/monsters/<id>`), whose rarities fit the icons in the video.
- `looks` with `sold` are earlier outfits, for comparison. Seaside A for 600 gems is in Dexerto (July 2024) and in the Japanese wiki wikiwiki.jp/nenaiko.

**Values.** Each offer shows how many times its price the same contents would cost with gems, at the regular 3,000 gem pack in the app ("2.1×"). The best is on top, but for the limited time offers. Below it stands what each item costs in the offer and what it usually costs in the app, gems per 100: the user asked for it on 2027-01-01, because the number alone did not say what one potion costs. The parts of an outfit count as one thing (`groupOutfits`). The quest prices in the app and the cost of one item use the same gem price. The user decided on 2027-01-01 that the hunter passes are not the measure, and that no offer is called "not worth it": a pass gives a fixed number of gems once in 30 days, so its price is no option once they are spent. The passes have their own section, each with its subscription plan in one line; `PASS_PERKS` in `assets/value.js` says what else a pass gives.

**Limited time.** `limitedOffers` in `assets/value.js`: everything with an end date (`to`, from `endTimeMs` in the store) or in the category `LIMITED_TIME`, gem packs too, but not the premium quests, which show their own date. The first to end is on top (Zed, 2027-01-02), then the best value, and offers without an end date come last. The store gives the time in UTC and the page shows it in the visitor's time zone. The page looks every minute and takes out what has ended. An offer without an end date says so. In the app view it shows `appOffers`.

## C. Daily check

Suggested shape:

- `tools/update-offers.mjs` (written; `--dry-run` shows the changes, `--from` and `--from-ja` read saved copies of the English and Japanese page, `--accept-large-changes` overrides the checks for mass changes, exit code 2 means "written, but read the Check: lines"): reads the store, writes `data/offers.json`, and first moves the old content to `data/offers.previous.json`, but only when something changed. It must stop with a clear message and leave the files alone when the structure is not recognised, a price is missing or zero, there are fewer than about 10 offers for sale, or most prices changed at once.
- `.github/workflows/update-offers.yml` runs the script every two hours without AI, because the user wants the prices to follow the store on the same day (2027-01-01), and pushes the offer files to `main` (`tools/publish-offers.sh`, which uses `tools/push-to-main.sh`). Any exit code but 0, or a failing test, publishes nothing and fails the run. It opens no public issue; the user asked for that on 2027-01-01.
- When the update fails, `update-offers.mjs --notice-only` compares the ids in the store with the last good file. If there are new ones, it writes `newSince` to `offers.json`, and the page says that new offers came out on that day and will be added soon. The next successful update removes it. An unreadable store page gives no notice; after three days the page warns about old prices.
- `.claude/skills/update-offers/SKILL.md`: the agent's instructions. Every morning it looks at the runs, starts today's if GitHub has not yet (its schedule runs up to seven hours late), records a failure on the private board, repairs the script, sends a pull request, and starts the workflow on the pull request's branch, which publishes only the offer files. When the page is confirmed right, the agent merges its own repair; the user asked for this so that nothing waits for them.
- The daily scheduled task that starts the agent lives in the user's Claude project, not in this repository.

## D. Nightly game data

`.github/workflows/update-game-data.yml` refreshes `data/mhn.json` and `data/names-ja.json` every night without AI (`tools/publish-data.sh` pushes them to `main`). What goes wrong fails the run. It opens no public issue, as the user asked; an agent looks at the runs in the morning, records failures on the private board and repairs them (`.claude/skills/update-game-data/SKILL.md`).

**Sources.** On 2027-01-01 mhn.quest had the whole of Season 12 but not the element values of the Daimyo Hermitaur weapons or the Style Customization of the riftborne Pink Rathian and Coral Pukei-Pukei (23 November). The official site turned out to publish every weapon, armor piece, skill, driftstone and monster, so its numbers now win.

- The official pages `/en/weapons`, `/en/armor`, `/en/skills` and `/en/monsters` hold their data as JSON in the `props` of the largest `<root-island>`. Attack, element and affinity are listed per grade and level, skills with the game's own numbers (`effectAmount`). There is no `robots.txt`.
- On that day 714 of its 775 weapons were the same on mhn.quest, and every damage skill in `data/effects.json` had the game's numbers.
- Only mhn.quest has event gear, motion values, hit zones, the strength of monster attacks, uptimes and Style Customization bonuses. If it cannot be read, those stay as they were, the official numbers still arrive, and the run fails after publishing.
- A skill that needs Style Customization level 10 is in the official list without that condition. The condition comes from mhn.quest. Where mhn.quest lacks it, an advanced skill (`_SECRET`) on a weapon that can be customized gets level 10, as the official news say.
- `data/event-weapons.json` holds what mhn.quest lacks about event weapons, by hand, with its sources. As soon as mhn.quest has the Style Customization of such a weapon, its own numbers are used and the log asks to remove ours. It began with Twin Wreathes and Wrapping Bow, which got styles on 2026-12-23. Their automatic bonuses come from mhnowcalc.com, whose Snow Shovel table and final values agree with ours. Levels 10, 15 and 20 offer what mhss.site gives for all weapons, and our other tables confirm it: attack 100 or affinity 10, and element 100, or 50 for an ailment. Only Spring 26 (only attack) differs. The grade that unlocks Solidarity on the bow is not published; 6 is where mhn.quest lets the bow start. That skill is not counted in the damage.
- mhn.quest may list a weapon's customization with an empty table, as for Espinas (riftborne since 2026-12-17) and Carnival 26 (styles, and customization up to level 5). That counts as `sc: "unknown"`: the page offers the styles and says that the bonuses are not published.
- A monster only the official site has gets no hit zones, and `roar: null` counts as one that may roar, until mhn.quest lists it.
- Skills are matched by the official `kind`, kept in `mhn.json`, and by English name only the first time. Ammo names are learned from the guns both sites have, by majority; the official recoil and reload win.
- The store's items are part of the offers update (B). Materials and accessories are not on any page of ours, so they are not collected, although the official monster pages list the materials.

**What needs a look** (`tools/check-game-data.mjs`):

- Skills that are new, or whose numbers in the game changed since they were last compared with `data/effects.json`, and entries there that match no skill. `tools/skills-reviewed.json` holds a fingerprint of each compared skill.
- Values no source has yet: bonuses, element values, hit zones. Gaps somebody already looked into are in `tools/known-gaps.json`.
- Event weapons that any post on the first four pages of the official news describes with their type and element, one day after the event starts: the weapon itself, its skills, and its styles if the post says it can be customized. Our data does not have the weapon names of the posts, so a weapon is matched by type, element and skills among the event sets.
- The log also lists every post of the last 45 days (`Post:`). Small updates often stand only in prose, which the script cannot judge, so the morning agent reads each new post and keeps the list of those it has read on the private board.
- Monsters and skills on the cards of the newest `seasonNNannounce` news page that the database still lacks three days after the season starts. What arrives in the middle of a season has no such cards.

More than 30% of the weapons or armor changing at once, or a weapon losing half of its attack or element, stops the update, unless it is started with `accept_large_changes`. So does a part that goes missing, such as hit zones or skills (`COUNTS` in `tools/official-data.mjs`), and that cannot be overridden.

**Running it by hand.**

- `node tools/update-db.mjs [--from <folder>] [--accept-large-changes]`. Exit code 0: all fine. 1: nothing written. 2: written, but without mhn.quest. The folder holds saved pages: mhn.quest's `index.html` and assets, and `official-<page>.html` (and `official-<page>-ja.html`) for weapons, armor, skills and monsters.
- `node tools/check-game-data.mjs [--no-news] [--reviewed "<skill name>"] [--known "<gap>"]`. Exit code 2: a `Check:` line needs a look. `--reviewed` records that a skill was compared with `data/effects.json`, `--known` that nobody can fill a gap yet, also one from the news; nothing else is ever written.
- `bash tools/publish-data.sh "<commit subject>" <file in data/> ...` puts only those files on top of `main`. It tries three times, because another workflow may push at the same moment.
- The workflow, started by hand on another branch, runs that branch's script and publishes only the two data files to `main`. GitHub often starts the nightly run hours late, so the morning agent starts it when there is none yet.

**Reading mhn.quest** (`tools/update-db.mjs`):

- New weapons can appear there before their element values do; they get zeros and `partial: true`.
- The strength of monster attacks is a table in its main script, `{monster: {move: power or [power, ...]}}`, found by three known monster keys.
- `uptime` is the share of a hunt each skill is active, in %, from its Compare page. `elder` is for elder dragons, whose hunts are longer, and `fixed` means always active.
- Japanese names are its own, looked up by the English one. What it has not translated comes from the official Japanese pages.
- A weapon's values start at the grade it is forged at. One that gets weaker when upgraded is taken for a typo at the source: the value stays and is flagged `suspect`, and the update stops only if that happens to more than 5% of weapons.
- `mhn.json` is written with one record per line, so that the diff of each update can be read.
