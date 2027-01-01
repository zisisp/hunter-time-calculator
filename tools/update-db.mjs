// Rebuilds data/mhn.json from mhn.quest, with the official site's numbers on top (official-data.mjs).
// If mhn.quest cannot be read, its part stays as it was and only the official numbers are brought up to date.
// Usage: node update-db.mjs [--from <folder with downloaded files>] [--accept-large-changes]
// In that folder: mhn.quest's index.html and assets, and official-<page>.html and official-<page>-ja.html.
// Exit code: 0 all fine, 1 nothing written, 2 written, but without mhn.quest.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readLiterals } from './read-literals.mjs';
import { buildCombos } from './combos.mjs';
import { PAGES, japaneseNames, overlay, pageUrl, readPage } from './official-data.mjs';

const SITE = 'https://mhn.quest';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'data/mhn.json');
const from = process.argv.includes('--from') ? process.argv[process.argv.indexOf('--from') + 1] : null;
const fail = m => { console.error(`Database NOT updated: ${m}`); process.exit(1); };
const ALL_AT_ONCE = 0.3; // a larger share of weapons changing in one night is more likely a misread page than a rebalance
process.on('uncaughtException', e => fail(`${e.message} (${e.stack?.split('\n')[1]?.trim() ?? 'no position'})`)); // the nightly report quotes this line

async function download(url, what) {
  const r = await fetch(url, { headers: { 'user-agent': 'mhn-helper (daily data sync)' }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${what} answered ${r.status}`);
  return r.text();
}
async function get(name) {
  if (from) return fs.readFileSync(path.join(from, name === '' ? 'index.html' : path.basename(name)), 'utf8');
  return download(`${SITE}/${name}`, `mhn.quest ${name || 'homepage'}`);
}
const officialPage = async (page, lang) => readPage(from ? fs.readFileSync(path.join(from, `official-${page}${lang === 'en' ? '' : `-${lang}`}.html`), 'utf8') : await download(pageUrl(page, lang), `the official ${page} page`), page);
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : null, JA = path.join(root, 'data/names-ja.json');
const effects = JSON.parse(fs.readFileSync(path.join(root, 'data/effects.json'), 'utf8')).skills;

/** Everything mhn.quest has. Throws when it cannot be read. */
async function readMhnQuest() {
const pick = (text, re, what) => { const m = re.exec(text); if (!m) throw new Error(`could not find ${what}; the layout of mhn.quest has changed`); return m[1]; };
const html = await get('');
const main = pick(html, /assets\/(index-[\w-]+\.js)/, 'the main script');
const enFile = pick(html, /assets\/(en-[\w-]+\.json)/, 'the English texts');
const code = await get(`assets/${main}`);
const files = Object.fromEntries(['data', 'motions', 'smelt'].map(k => [k, pick(code, new RegExp(`\\./(${k}-[\\w-]+\\.js)`), `the ${k} file`)]));
const [data, motions, smelt] = await Promise.all(Object.values(files).map(async f => readLiterals(await get(`assets/${f}`))));
const en = JSON.parse(await get(`assets/${enFile}`));
const d = data.default, stones = smelt.default;
if (!d?.eq || !d?.set || !d?.weaponVal || !stones?.color || !motions?.default) throw new Error('a data table of mhn.quest is missing');

// skills --------------------------------------------------------------------
const keys = new Set();
const each = (l, f) => l.forEach(x => f(x.skill));
for (const s of Object.values(d.eq)) for (const l of Object.values(s)) if (Array.isArray(l)) each(l, k => keys.add(k));
for (const g of [...Object.values(stones.color), stones.general, ...Object.values(stones.event)]) g.skills.forEach(k => keys.add(k));
for (const k of Object.keys(effects)) if (en.skill[k]) keys.add(k);
const skills = [...keys].map(key => ({ key, name: en['skill-name'][key] ?? key, max: en.skill[key]?.length ?? 5, desc: en.skill[key] ?? [], ...(effects[key] ? {} : { unmodelled: true }) }));
const id = Object.fromEntries(skills.map((s, i) => [s.key, i]));
const list = l => l.map(e => ({ s: id[e.skill], at: [].concat(e.unlock), lv: [].concat(e.lv), ...(e.sc ? { sc: e.sc } : {}) }));

// equipment -----------------------------------------------------------------
const ELE = new Set(d.elements);
const title = k => en['monster-name'][k] ?? k;
const sets = Object.entries(d.set).filter(([k, v]) => !v.hidden && !v.notReleased && d.eq[k]).map(([key, v]) => ({ key, name: title(key), unlock: v.unlock, ...(v.evtOnly ? { event: true } : {}) }));
const weapons = [], armor = Object.fromEntries(d.armorType.map(p => [p, []]));
for (const { key } of sets) {
  const v = d.set[key], eq = d.eq[key];
  for (const type of d.weaponType) {
    if (!d.matForge[key]?.includes(type)) continue;
    const eff = v.eff?.[type] ?? v.eff?.all, vals = eff && v[eff];
    if (!vals || !d.weaponVal[vals.base]) continue;
    const ele = eff.replace(/\d/, ''), sc = v.sc && (v.sc[type] ?? v.sc.all);
    const w = { set: key, type, ele: ele === 'white' ? null : ele, atk: d.weaponVal[vals.base].slice(0, 50), skills: list(eq[type] ?? eq.weapon ?? []) };
    if (vals.ele) { w.eleVal = d.weaponVal[vals.ele]?.slice(0, 50); if (!w.eleVal) { w.eleVal = Array(50).fill(0); w.partial = true; } } // new weapons can appear before their element values do
    if (vals.crit) w.aff = d.weaponVal[vals.crit].slice(0, 50);
    if (sc) w.sc = sc;
    if (type === 'bow') w.arrow = (v.arrow ?? []).map(a => a.join(''));
    if (type === 'charge-blade') w.v = v.phial === 'power' ? 'element' : 'impact';
    if (type === 'gunlance') w.v = v.shelling;
    if (type === 'heavy-gun') w.v = String(v['heavy-gun-sp'] ?? 0);
    const cat = a => ['spread', 'pierc', 'sticky', 'slicing', 'cluster', 'wyvern'].find(c => a.includes(c))?.replace('pierc', 'pierce') ?? (['sleep', 'poison', 'paralysis'].includes(a) ? a : 'normal');
    const ammo = type === 'light-gun' ? v.ammo : type === 'heavy-gun' ? v['heavy-ammo'] : null;
    if (ammo) w.ammo = ammo.map(([a, n, rec, rel]) => { const c = cat(a), q = d['ammo-default'][c === 'poison' || c === 'paralysis' ? 'sleep' : c] ?? [3, 2, 2]; return { name: en.ammo[a] ?? a, cat: c, n: n ?? q[0], rec: rec ?? q[1], rel: rel ?? q[2] }; });
    weapons.push(w);
  }
  for (const p of d.armorType) if (eq[p]) armor[p].push({ set: key, slots: eq.slot?.[p] ?? [], skills: list(eq[p]) });
}
const drift = [
  ...Object.entries(stones.color).map(([k, v]) => ({ key: k, name: `${en['driftstone-color'][k] ?? k} driftstone`, skills: v.skills.map(s => id[s]), rare: v.rare.map(s => id[s]) })),
  { key: 'general', name: 'Any driftstone', skills: stones.general.skills.map(s => id[s]), rare: [] },
  ...Object.entries(stones.event).map(([k, v]) => ({ key: k, name: `Mysterious driftstone ${k.replace('event-', '').toUpperCase()}`, event: true, skills: v.skills.map(s => id[s]), rare: (v.rare ?? []).map(s => id[s]) })),
];
// strength of each monster's attacks: a table in the main script, {monster: {move: power or [power, ...]}}
const moves = readLiterals(code, { all: true }).find(v => v && typeof v === 'object' && !Array.isArray(v) && ['rado', 'khez', 'rathi'].every(k => Object.values(v[k] ?? {}).flat().some(x => typeof x === 'number'))) ?? {};
const power = key => { const l = Object.values(moves[key] ?? {}).flatMap(v => [v].flat().filter(x => typeof x === 'number' && x > 0)); return l.length ? { power: Math.round(l.reduce((a, b) => a + b, 0) / l.length) } : {}; };
const immune = g => { const l = ['poison', 'paralysis', 'sleep', 'blast'].filter(k => g[k] === 0); return l.length ? { immune: l } : {}; };
const monsters = Object.entries(d.guide).map(([key, g]) => ({ key, name: title(key), weak: g.weakness ?? {}, roar: !!g.shout, ...immune(g), ...power(key), ...(d.set[key]?.elder ? { elder: true } : {}),
  parts: Object.entries(g.physiology ?? {}).filter(([k, p]) => /^[a-z-]+$/.test(k) && !k.startsWith('-') && k !== 'mud' && typeof p[0] === 'number').map(([k, p]) => ({ name: en['monster-parts'][k] ?? k, hz: [p[0], p[1] ?? p[0], p[2] ?? p[0]] })) }));

// share of the fight each skill is active, in %, from the site's Compare page. `elder`: against elder dragons, whose hunts are longer. `fixed`: always active
const uptime = {};
for (const [k, v] of Object.entries(d.compareSkills)) { const { icon, ...w } = v; uptime[k] = w; }
const label = (type, k) => { const t = en.motion[['light-gun', 'heavy-gun'].includes(type) ? 'bowgun' : type]?.[k] ?? en.motion[k]; return typeof t === 'string' ? t : k.replace(/-/g, ' '); };
const combos = buildCombos(motions.default);
for (const [type, c] of Object.entries(combos)) {
  c.styles = c.styles.map(s => label(type, s).replace(/ Style$/, ''));
  for (const x of [...c.combos, ...c.sp]) { x.names = x.steps.map(s => label(type, s)); for (const k of ['mv', 'sp', 'air', 'art', 'chg']) x[k] = Math.round(x[k] * 10) / 10; }
}
const db = {
  source: { site: SITE, files: { ...files, en: enFile } },
  elements: d.elements, types: d.weaponType.map(k => ({ key: k, name: en.parts['weapon-type'][k], styles: combos[k].styles, stylesListed: d['sc-weapons'].includes(k) })),
  skills, sets, weapons, armor, driftstones: drift, monsters, uptime, combos, sc: d.sc,
  frames: { recoil: d.recoilSpeeds, reload: d.reloadSpeeds },
};

// the site's own Japanese names, looked up by the English one
const jaFile = pick(code, /\.\/(lang-ja-[\w-]+\.js)/, 'the Japanese texts');
const ja = readLiterals(await get(`assets/${jaFile}`)).default ?? {}, namesJa = {};
const pair = (a, b) => { for (const [k, v] of Object.entries(a ?? {})) { if (typeof v === 'string' && typeof b?.[k] === 'string') namesJa[v.replace(/ Style$/, '')] ??= b[k].replace(/スタイル$/, ''); else if (v && typeof v === 'object') pair(v, b?.[k]); } };
for (const k of ['skill-name', 'monster-name', 'ammo']) pair(en[k], ja[k]);
pair(en.parts['weapon-type'], ja.parts?.['weapon-type']);
pair(en.motion, ja.motion);
if (skills.filter(s => namesJa[s.name]).length < skills.length * 0.9) throw new Error('most Japanese skill names of mhn.quest are missing');
return { db, namesJa };
}

// both sources together -------------------------------------------------------
let quest = null, lost = null;
try { quest = await readMhnQuest(); } catch (e) { if (!old) throw e; lost = e.message; }
const db = quest?.db ?? structuredClone(old), namesJa = quest?.namesJa ?? JSON.parse(fs.readFileSync(JA, 'utf8'));
for (const w of db.weapons) delete w.suspect;
const official = Object.fromEntries(await Promise.all(PAGES.map(async p => [p, await officialPage(p, 'en')])));
const { corrected, notes } = overlay(db, official, new Set(Object.keys(effects)));
db.source = { ...db.source, official: pageUrl('weapons') };
if ([...db.skills, ...db.monsters].some(x => !namesJa[x.name])) { // new ones that mhn.quest has not translated
  const ja = Object.fromEntries(await Promise.all(['skills', 'monsters'].map(async p => [p, await officialPage(p, 'ja').catch(e => { notes.push(`Japanese names: ${e.message}`); })])));
  const names = japaneseNames(official, ja);
  for (const x of [...db.skills, ...db.monsters]) if (names[x.name]) namesJa[x.name] ??= names[x.name];
}
const { weapons, armor, skills, sets, monsters, driftstones: drift, combos } = db, title = k => sets.find(s => s.key === k)?.name ?? k;

// checks: never replace a good database with a broken or shrunken one ---------
const problems = [];
const need = (n, min, what) => n >= min || problems.push(`only ${n} ${what}`);
need(weapons.length, 700, 'weapons'); need(drift.length, 7, 'driftstones'); need(skills.length, 120, 'skills'); need(monsters.length, 50, 'monsters');
Object.keys(armor).forEach(p => need(armor[p].length, 60, p));
for (const w of weapons) if (w.atk.length < 50 || !(w.atk[49] > 0) || (db.elements.includes(w.ele) && !w.eleVal)) problems.push(`bad values for ${w.set} ${w.type}`);
// a weapon that gets weaker when upgraded is a typo at the source: keep the value, flag it, and stop only if it is everywhere
const odd = [];
if (monsters.filter(m => m.power).length < monsters.length * 0.4) problems.push('the strength of most monster attacks is missing');
for (const w of weapons) {
  const i = [w.atk, w.eleVal ?? []].flatMap(v => v.flatMap((x, i) => i && x < v[i - 1] ? [i] : [])); // values start at the grade the weapon is forged at
  if (i.length) { w.suspect = i; odd.push(`${title(w.set)} ${w.type} grade ${Math.floor(i[0] / 5) + 1} level ${i[0] % 5 + 1}`); }
}
if (odd.length > weapons.length * 0.05) problems.push(`${odd.length} weapons lose power when upgraded`);
for (const { key: t } of db.types) if (!combos[t] || !combos[t].sp.length || (!combos[t].combos.length && !combos[t].ammo)) problems.push(`no moves for ${t}`);
if (JSON.stringify([weapons, armor, drift]).includes('null,null')) problems.push('missing references');
if (old) for (const k of ['weapons', 'skills', 'sets', 'monsters']) if (db[k].length < old[k].length * 0.95) problems.push(`${k} shrank from ${old[k].length} to ${db[k].length}`);
if (old && !process.argv.includes('--accept-large-changes')) {
  const before = new Map(old.weapons.map(w => [`${w.set} ${w.type}`, w])), both = weapons.filter(w => before.has(`${w.set} ${w.type}`));
  const moved = both.filter(w => ['atk', 'eleVal', 'aff'].some(k => JSON.stringify(w[k]) !== JSON.stringify(before.get(`${w.set} ${w.type}`)[k])));
  if (moved.length > both.length * ALL_AT_ONCE) problems.push(`${moved.length} of ${both.length} weapons changed their values at once, such as ${moved.slice(0, 5).map(w => `${title(w.set)} ${w.type}`).join(', ')}`);
}
if (problems.length) fail([...new Set(problems)].slice(0, 12).join('; '));

const jaText = JSON.stringify(namesJa, null, 0).replaceAll('","', '",\n"') + '\n';
if (!fs.existsSync(JA) || fs.readFileSync(JA, 'utf8') !== jaText) { fs.writeFileSync(JA, jaText); console.log('Japanese names updated.'); }

const strip = x => { const { updated, source, ...r } = x ?? {}; return JSON.stringify(r); };
if (old && strip(old) === strip(db)) console.log('No changes.');
else {
  db.updated = new Date().toISOString().slice(0, 10);
  // one record per line keeps the diffs of each update readable
  const rows = v => Array.isArray(v) && v.length > 14 ? `[\n${v.map(x => JSON.stringify(x)).join(',\n')}\n]` : v && typeof v === 'object' && !Array.isArray(v) ? `{\n${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}:${Array.isArray(x) && x.length > 14 ? rows(x) : JSON.stringify(x)}`).join(',\n')}\n}` : JSON.stringify(v);
  fs.writeFileSync(OUT, `{\n${Object.entries(db).map(([k, v]) => `${JSON.stringify(k)}:${rows(v)}`).join(',\n')}\n}\n`);
  JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const names = (k, f) => { const o = new Set((old?.[k] ?? []).map(f)); return db[k].filter(x => !o.has(f(x))).map(f); };
  console.log(old ? 'Updated.' : 'Created.');
  if (old) for (const [k, f] of [['sets', x => x.name], ['skills', x => x.name], ['driftstones', x => x.name], ['monsters', x => x.name]]) { const n = names(k, f); if (n.length) console.log(`New ${k}: ${n.join(', ')}`); }
}
console.log(`${weapons.length} weapons, ${Object.values(armor).flat().length} armor pieces, ${skills.length} skills, ${drift.length} driftstones, ${monsters.length} monsters`);
if (corrected.length) console.log(`The official site differs from mhn.quest in ${corrected.length} places, and was followed:\n  ${corrected.join('\n  ')}`);
for (const n of notes) console.log(`Note: ${n}`);
if (odd.length) console.log(`Values that look like typos at the source (kept as they are): ${odd.join('; ')}`);
if (lost) { console.log(`Check: mhn.quest could not be read, so moves, event gear and hit zones were kept as they were: ${lost}`); process.exitCode = 2; }
