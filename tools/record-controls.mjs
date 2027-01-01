import fs from 'node:fs';
import { createRequire } from 'node:module';
import { createFinder, loadEngine } from '../assets/build-engine.js';
import { customized, ourKey, gapsOf, perHundred, siteKey } from './controls.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const file = (name) => new URL(`../${name}`, import.meta.url), json = (name) => JSON.parse(fs.readFileSync(file(name), 'utf8'));
const db = json('data/mhn.json'), effects = json('data/effects.json'), book = json('tools/controls.json'), started = Date.now();
const SITE = book.site, kept = new Map();

async function openSite(browser) {
  const context = await browser.newContext({ viewport: { width: 1300, height: 1400 } });
  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (!url.startsWith(SITE) || route.request().method() !== 'GET') return route.abort();
    if (!kept.has(url)) kept.set(url, route.fetch().then(async (r) => ({ status: r.status(), contentType: r.headers()['content-type'], body: await r.body() })));
    const answer = await kept.get(url).catch(() => null);
    return answer ? route.fulfill(answer) : route.abort();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(SITE, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__appDataJson);
  return page;
}

async function openCompare(page, settings) {
  await page.evaluate((all) => { for (const [k, v] of Object.entries(all)) localStorage[k] = typeof v === 'string' ? v : JSON.stringify(v); },
    { section: 'compare', skillBias: 'true', bowGunFix: 'false', eleNull: 'false', userFactor: {}, skillDisabled: {}, compare: [], ...settings });
  await page.reload({ waitUntil: 'load' });
  await page.getByText('Load Current Build').first().waitFor();
}

async function autoOptimize(page, control, listed) {
  const ids = await page.evaluate(([type, set]) => { const o = window.__appDataJson; return { weapon: o.set[set].id, type: Object.keys(o.weapons).find((k) => o.weapons[k] === type) }; }, [control.type, control.weapon]);
  const allowed = control.skills.map(siteKey);
  await openCompare(page, {
    skillDisabled: Object.fromEntries(listed.filter((k) => !allowed.includes(k)).map((k) => [k, true])),
    equip: { weapon: ids.weapon, helm: null, mail: null, gloves: null, belt: null, greaves: null, 'weapon-type': ids.type }, eqGrade: { weapon: 10 },
    includeDriftStones: 'false', compareWithDriftstones: 'false', autoBestItems: '1', autoBuildMaxGrade: '8',
  });
  await page.getByText('Load Current Build').click();
  await page.getByText('Auto Optimize').first().click();
  await page.locator('.menu-auto-best-build .overlay-footer button').click();
  await page.waitForFunction(() => JSON.parse(localStorage.compare).length > 1, null, { timeout: 40_000 });
  return JSON.parse(await page.evaluate(() => localStorage.compare))[0][1];
}

function singleSkills(listed) {
  const WEAPON = { fire: 'ratha', water: 'jyur', thunder: 'zino', ice: 'legi', dragon: 'devi' }, out = [];
  const BLIGHTS = [{ 鬼火纏身: 1 }, { 泡沫之舞: 3 }, { 堅忍不拔: 3 }, { 劫血纏身: 1 }, { 鬼火纏身: 3, 泡沫之舞: 3 }];
  for (const s of db.skills.filter(({ key }) => effects.skills[key] && listed.includes(siteKey(key)))) {
    const own = effects.skills[s.key], ele = own.find((e) => e.e)?.e ?? 'fire', need = own.find((e) => e.need)?.need;
    const beside = { ...(need ? { [need]: 5 } : {}), ...(['會心擊【屬性】', '超會心'].includes(s.key) ? { 看破: 5 } : {}) };
    for (const type of [...new Set(own.flatMap((e) => e.types ?? ['long-sword']))].slice(0, 2)) {
      const wish = { '攻擊增強【會心】': 'narg', 凶會心: 'tigr' }[s.key] ?? WEAPON[ele];
      const weapon = (db.weapons.find((w) => w.type === type && w.set === wish) ?? db.weapons.find((w) => w.type === type && w.ele === ele)).set;
      for (let l = 1; l <= s.max; l++) for (const blight of own.some((e) => e.k === 'statusDmg') ? BLIGHTS : [{}]) out.push({ key: s.key, type, weapon, levels: { ...beside, ...blight, [s.key]: l } });
    }
  }
  return out;
}

const browser = await chromium.launch();
try {
  const pages = await Promise.all([0, 1, 2].map(() => openSite(browser)));
  const listed = await pages[0].evaluate(() => Object.keys(window.__appDataJson.compareSkills));
  const queue = [...book.controls];
  await Promise.all(pages.map(async (page) => {
    while (queue.length) {
      const c = queue.shift(), weapon = db.weapons.find((w) => w.type === c.type && w.set === c.weapon), found = await autoOptimize(page, c, listed);
      c.values = customized(db, weapon, c.sc, c.choice);
      c.armor = found.eq.armor;
      c.levels = Object.fromEntries(Object.entries(found.skills).map(([k, n]) => [ourKey(k, weapon.ele), n]));
    }
  }));
  book.skills = singleSkills(listed).map((s) => ({ ...s, values: customized(db, db.weapons.find((w) => w.type === s.type && w.set === s.weapon), 0, []) }));

  const rows = [...book.controls, ...book.skills], choiceOf = (c) => c.choice.map((k, i) => db.sc[db.weapons.find((w) => w.type === c.type && w.set === c.weapon).sc][10 + 5 * i].find(([x]) => x === k));
  await openCompare(pages[0], { compare: rows.map((r, i) => [i + 1, { eq: { weapon: r.weapon, type: r.type, armor: {} }, grade: { weapon: [10, 5] },
    skills: Object.fromEntries(Object.entries(r.levels).map(([k, n]) => [siteKey(k), n])), ...(r.sc ? { sc: { lv: r.sc, choice: choiceOf(r) } } : {}) }]) });
  for (const r of rows) r.totals = [];
  for (const monster of book.monsters) {
    if (monster) {
      await pages[0].getByText('Target Monster').click();
      await pages[0].locator(`.target-monster-item:has(img[src="monster/${monster}.png"])`).click();
      await pages[0].waitForTimeout(700);
    }
    const totals = await pages[0].evaluate(() => [...document.querySelectorAll('#results .compare-result .actual-sum')].map((e) => Number(e.querySelector('span').textContent.replace(/,/g, ''))));
    if (totals.length !== rows.length) throw new Error(`mhn.quest shows ${totals.length} of ${rows.length} builds`);
    rows.forEach((r, i) => r.totals.push(totals[i]));
  }
} finally { await browser.close(); }

book.recorded = new Date().toISOString().slice(0, 10);
book.uptime = db.uptime;
book.combos = db.combos;
book.frames = db.frames;
book.weak = Object.fromEntries(book.monsters.filter(Boolean).map((k) => { const { weak, roar, immune, elder } = db.monsters.find((m) => m.key === k); return [k, { weak, roar, immune, elder }]; }));
for (const [key, d] of Object.entries(book.differences)) {
  const gaps = book.skills.filter((s) => s.key === key).flatMap((s) => gapsOf(db, effects, book, s)).map(({ gap }) => gap * 100);
  d.percent = [Math.min(...gaps), Math.max(...gaps)].map((x) => Math.round(x * 10) / 10);
}
const lines = (list) => `[\n${list.map((x) => `    ${JSON.stringify(x)}`).join(',\n')}\n  ]`;
fs.writeFileSync(file('tools/controls.json'), `{\n${Object.entries(book).map(([k, v]) => `  ${JSON.stringify(k)}: ${Array.isArray(v) && typeof v.at(-1) === 'object' ? lines(v) : JSON.stringify(v)}`).join(',\n')}\n}\n`);

const finder = createFinder(db, effects, await loadEngine(fs.readFileSync(file('assets/engine.wasm'))));
let same = 0;
for (const c of book.controls) {
  const weapon = db.weapons.findIndex((w) => w.type === c.type && w.set === c.weapon), plain = { ...c, style: 0, values: customized(db, db.weapons[weapon], 0, []) };
  const [set] = finder.find(weapon, { grade: 10, level: 5, sc: 0, style: 0, armorGrade: 8, driftstones: false, hp: 'any', ignore: Object.keys(effects.skills).filter((k) => !c.skills.includes(k)) }, 1);
  const levels = Object.fromEntries([...set.levels].map(([s, n]) => [db.skills[s].key, n]).filter(([k]) => c.skills.includes(k)));
  const ours = perHundred(db, effects, { ...plain, levels }, null), theirs = perHundred(db, effects, plain, null);
  if (Math.abs(ours / theirs - 1) < 0.0005) same++;
  else console.log(`${c.type}, style ${c.style}: our best set does ${((ours / theirs - 1) * 100).toFixed(1)}% per hit against theirs. Ours ${JSON.stringify(levels)}, theirs ${JSON.stringify(c.levels)}`);
}
console.log(`${book.controls.length} controls and ${book.skills.length} single skills recorded in ${Math.round((Date.now() - started) / 1000)} s, ${kept.size} files read from mhn.quest. The best armor is as good in ${same} of ${book.controls.length}.`);
