/* Best build page: the choices, the workers and the answer.
 * The numbers come from build-worker.js. Text reaches the page through textContent only.
 */
import { settings } from './site.js';
import { TEXT } from './build-text.js';
import { PARTS, skillsLeftOut } from './build-model.js';

const $ = (id) => document.getElementById(id);
const KEY = 'mhn-helper:build';
const DEFAULTS = {
  type: 'shield-sword', weapon: 'best', grade: 10, level: 5, sc: 20, monster: '', armorGrade: 10, counters: 5,
  eventGear: true, events: false, group: false, poison: false, paralysis: false, health: 'full', exclude: [], stones: [],
};
const choice = { ...DEFAULTS, ...read() };
let db, effects, japanese = {};
let shown = null; // {index, byHealth: {full, low}, style}
let ranks = [], rankScope = 'type', rankAll = false;

function read() {
  try { return JSON.parse(localStorage.getItem(KEY) || '{}') ?? {}; } catch { return {}; }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* the choice lasts until the page closes */ }
}

/* ------------------------------------------------------------------ */
/* Text                                                                */
/* ------------------------------------------------------------------ */

const T = () => TEXT[settings.lang] ?? TEXT.en;
const say = (name) => (settings.lang === 'ja' && japanese[name]) || name;
const sayAll = (names, by) => names.split(by).map(say).join(by);
const setName = (key) => say(db.sets.find((s) => s.key === key)?.name ?? key);
const typeName = (key) => say(db.types.find((t) => t.key === key).name);
const styleName = (type, style) => (style ? say(db.types.find((t) => t.key === type).styles[style - 1]) : T().noStyle);
const number = (n) => (Math.round(n / 100) * 100).toLocaleString(settings.lang);

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) { if (k in node) node[k] = v; else node.setAttribute(k, v); }
  node.append(...children.filter((c) => c != null));
  return node;
}

/* ------------------------------------------------------------------ */
/* Workers                                                             */
/* ------------------------------------------------------------------ */

/* The first worker answers for the chosen weapon; all of them share a ranking. */
const pool = [];
const waiting = new Map();
let nextId = 0;

function worker(i) {
  if (!pool[i]) {
    pool[i] = new Worker(new URL('./build-worker.js', import.meta.url), { type: 'module' });
    pool[i].onmessage = ({ data }) => {
      const w = waiting.get(data.id);
      waiting.delete(data.id);
      if (data.error) w?.reject(new Error(data.error)); else w?.resolve(data.results);
    };
    pool[i].onerror = () => { // the worker never started
      pool[i] = null;
      for (const [id, w] of waiting) if (w.worker === i) { waiting.delete(id); w.reject(new Error('worker')); }
    };
  }
  return pool[i];
}
const ask = (i, index, options, effort) => new Promise((resolve, reject) => {
  const id = ++nextId;
  worker(i);
  waiting.set(id, { resolve, reject, worker: i });
  pool[i].postMessage({ id, index, options, effort });
});

function options(hp = choice.health) {
  const events = choice.eventGear ? [] : db.sets.filter((s) => s.event).flatMap((s) => PARTS.map((p) => `${p}:${s.key}`));
  return {
    grade: choice.grade, level: choice.level, sc: choice.sc, monster: choice.monster, armorGrade: choice.armorGrade, hp,
    events: choice.events, group: choice.group, exclude: [...choice.exclude, ...events], excludeStones: choice.stones,
    teamAilments: ['poison', 'paralysis'].filter((a) => choice[a]), pace: { counters: choice.counters },
  };
}

const weaponsOf = (type) => db.weapons.map((w, i) => i).filter((i) => {
  const w = db.weapons[i];
  return (!type || w.type === type) && (choice.eventGear || !db.sets.find((s) => s.key === w.set)?.event) && w.atk[(choice.grade - 1) * 5 + choice.level - 1] > 0;
});

/** Ranks weapons. One type and element stays on one worker, because each search starts from the ones before it. */
async function rank(list, current, progress) {
  const groups = new Map();
  for (const i of list) { const k = `${db.weapons[i].type}|${db.weapons[i].ele}`; groups.set(k, [...(groups.get(k) ?? []), i]); }
  const queue = [...groups.values()].sort((a, b) => b.length - a.length), o = options(), out = [];
  const run = async (n) => {
    for (let group = queue.shift(); group; group = queue.shift()) for (const index of group) {
      if (!current()) return;
      const results = await ask(n, index, o, 0);
      const best = results.reduce((a, b) => (b.damage > (a?.damage ?? 0) ? b : a), null);
      if (best) out.push({ index, ...best });
      if (current()) progress(out.length, list.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) }, (_, n) => run(n)));
  return out.sort((a, b) => b.damage - a.damage);
}

/* ------------------------------------------------------------------ */
/* Finding                                                             */
/* ------------------------------------------------------------------ */

let turn = 0;
const top = (results) => results.reduce((a, b) => (b.damage > (a?.damage ?? 0) ? b : a), null);

async function find() {
  const mine = ++turn, hp = choice.health, current = () => mine === turn;
  save();
  ranks = [];
  drawRanking();
  $('result').setAttribute('aria-busy', 'true');
  message(T().searching);
  try {
    let index = Number(choice.weapon);
    if (choice.weapon === 'best') {
      ranks = await rank(weaponsOf(choice.type), current, (a, b) => message(T().ranking(a, b)));
      if (!current()) return;
      rankScope = 'type';
      drawRanking();
      index = ranks[0]?.index;
    }
    if (index === undefined) return finish(T().nothing);
    if (!(db.weapons[index].atk[(choice.grade - 1) * 5 + choice.level - 1] > 0)) return finish(T().notForged);
    const byHealth = { [hp]: await ask(0, index, options(hp), 1) };
    if (!current()) return;
    if (!byHealth[hp].length) return finish(T().nothing);
    shown = { index, byHealth, style: top(byHealth[hp]).style };
    drawAnswer();
    finish('');
    if ($('rankBox').open && !ranks.length) drawRankingFor(rankScope);
    // what the other way to play would bring, once the answer is there
    const other = hp === 'full' ? 'low' : 'full', results = await ask(0, index, options(other), 1);
    if (current() && results.length) { byHealth[other] = results; drawAnswer(); }
  } catch (error) {
    if (!current()) return;
    console.error(error);
    finish(T().failed, true);
  }
}

const leftOut = () => choice.exclude.length + choice.stones.length;
const putBack = () => el('button', { type: 'button', className: 'secondary', textContent: T().putBack, onclick: () => { choice.exclude = []; choice.stones = []; find(); } });

function message(text, retry = false) {
  $('status').replaceChildren(text);
  $('status').hidden = !text;
  if (text === T().nothing && leftOut()) $('status').append(' ', putBack());
  if (retry) $('status').append(' ', el('button', { type: 'button', className: 'secondary', textContent: T().retry, onclick: () => location.reload() }));
}
function finish(text, retry) {
  $('result').setAttribute('aria-busy', 'false');
  message(text, retry);
  $('answer').hidden = !!text;
  if (!text) return;
  shown = null;
  if ($('rankBox').open) { drawRanking(); if (!retry) { $('rankStatus').textContent = text; $('rankStatus').hidden = false; } }
}

/* ------------------------------------------------------------------ */
/* Answer                                                              */
/* ------------------------------------------------------------------ */

const pressed = (label, value, on, onclick) => el('button', { type: 'button', onclick, 'aria-pressed': String(on) }, label, value == null ? null : el('small', { textContent: value }));

function drawAnswer() {
  if (!shown) return;
  const t = T(), { index, byHealth } = shown, w = db.weapons[index], results = byHealth[choice.health];
  const r = results.find((x) => x.style === shown.style) ?? top(results);
  const at = (hp) => byHealth[hp] && (byHealth[hp].find((x) => x.style === r.style) ?? top(byHealth[hp])).damage;
  // another weapon can be the best one at low health, and a search under way makes the kept results stale
  const switchHealth = (hp) => { if (hp === choice.health) return; choice.health = hp; save(); if (byHealth[hp] && choice.weapon !== 'best' && $('result').getAttribute('aria-busy') === 'false') { ranks = []; drawAnswer(); if ($('rankBox').open) drawRankingFor(rankScope); else drawRanking(); } else find(); };

  const out = [el('div', { className: 'headline' },
    el('p', { className: 'name', textContent: `${setName(w.set)} ${typeName(w.type)}${w.ele ? ` · ${t.elements[w.ele] ?? w.ele}` : ''}` }),
    el('p', { className: 'number', textContent: number(r.damage) }),
    el('p', { className: 'unit', textContent: t.damage }),
    el('button', { type: 'button', className: 'assumes', textContent: t.assumes(choice.armorGrade, w.sc && Object.keys(db.sc[w.sc] ?? {}).length ? choice.sc : null), onclick: () => { $('moreBox').open = true; const first = $('scField').hidden ? 'armorGrade' : 'sc'; $(first).focus({ preventScroll: true }); $('moreBox').scrollIntoView({ block: 'center' }); } }))];

  if (results.length > 1) out.push(el('div', { className: 'switch', role: 'group' }, ...results.map((x) => pressed(styleName(w.type, x.style), number(x.damage), x === r, () => { shown.style = x.style; drawAnswer(); }))));
  // the choice of health is only worth showing if it changes the set
  const twin = byHealth[choice.health === 'full' ? 'low' : 'full']?.find((x) => x.style === r.style);
  if (!twin || Math.abs(twin.damage - r.damage) > 1) out.push(el('div', { className: 'switch', role: 'group' }, ...['full', 'low'].map((hp) => pressed(t.health[hp], at(hp) ? number(at(hp)) : '…', hp === choice.health, () => switchHealth(hp)))));

  const skill = (id) => say(db.skills[id].name);
  const skip = (name, list, value) => el('button', { type: 'button', className: 'skip', textContent: '✕', title: t.leaveOut(name), 'aria-label': t.leaveOut(name), onclick: () => { choice[list].push(value); find(); } });
  out.push(el('p', { className: 'key', textContent: t.skipKey }));
  out.push(el('ul', { className: 'gear' }, ...r.pieces.map((p) => el('li', {},
    el('span', { className: 'part', textContent: t.parts[p.part] }),
    el('span', {}, el('span', { className: 'set', textContent: setName(p.set) }), ...p.stones.map((s) => el('div', { className: 'stone', textContent: skill(s) }))),
    skip(`${setName(p.set)} ${t.parts[p.part]}`, 'exclude', `${p.part}:${p.set}`)))));
  if (leftOut()) out.push(el('p', { className: 'left-out' }, t.left(leftOut()), putBack()));

  const notes = [];
  if (w.partial) notes.push(t.partial);
  if (['poison', 'paralysis', 'sleep', 'blast'].includes(w.ele)) notes.push(t.status);
  if (w.suspect?.includes((choice.grade - 1) * 5 + choice.level - 1)) notes.push(t.suspect);
  const monster = db.monsters.find((m) => m.key === choice.monster);
  if (monster && ['fire', 'water', 'thunder', 'ice', 'dragon'].includes(w.ele) && !monster.weak[w.ele]) notes.push(t.notWeak(say(monster.name), t.elements[w.ele]));
  if (r.style && !db.types.find((x) => x.key === w.type).stylesListed) notes.push(t.styleUnsure);
  out.push(...notes.map((n) => el('p', { className: 'note', textContent: n })));

  const line = (title, text) => el('li', {}, el('b', { textContent: title }), text);
  const kept = $('answer').querySelector('details')?.open;
  const more = el('details', { open: !!kept }, el('summary', { textContent: t.how }),
    el('ul', { className: 'play' },
      el('li', {}, `${t.health[r.stance.hp]}${settings.lang === 'ja' ? '。' : ', '}${t.play[r.stance.play]}${settings.lang === 'ja' ? '。' : '.'}`),
      line(t.repeat, sayAll(r.combo, ' → ')),
      r.counter && line((r.counter.limited ? t.limitedMove : t.counterMove)(r.counter.count), sayAll(r.counter.name, ' → ')),
      r.noFill ? el('li', { textContent: t.noSpecial }) : line(t.special(r.specials.toFixed(1)), sayAll(r.special, ', ')),
      ...r.bonuses.map((b, i) => line(t.bonuses(10 + i * 5), t.bonus[b])),
      el('li', { textContent: `${t.stats} ${Math.round(r.attack).toLocaleString()} · ${r.element ? `${t.element} ${Math.round(r.element).toLocaleString()} · ` : ''}${t.affinity} ${Math.round(r.affinity * 100)}%` })),
    el('ul', { className: 'skills' }, ...r.levels.slice().sort((a, b) => b[1] - a[1]).map(([s, l]) => el('li', {}, `${skill(s)} `, el('b', { textContent: Math.min(l, db.skills[s].max) })))));
  out.push(more);
  // the controls are new ones after every change: keep the keyboard where it was
  const controls = () => [...$('answer').querySelectorAll('button, summary')], place = controls().indexOf(document.activeElement), from = document.activeElement?.className;
  $('answer').replaceChildren(...out);
  $('answer').hidden = false;
  if (place >= 0) (controls()[place]?.className === from ? controls()[place] : controls().find((x) => x.className === from))?.focus({ preventScroll: true });
}

/* ------------------------------------------------------------------ */
/* Ranking                                                             */
/* ------------------------------------------------------------------ */

let rankTurn = 0;
async function drawRankingFor(scope) {
  const mine = ++rankTurn, search = turn, current = () => mine === rankTurn && search === turn;
  rankScope = scope;
  ranks = [];
  rankAll = false;
  drawRanking();
  $('rankStatus').hidden = false;
  try {
    let list = await rank(weaponsOf(scope === 'type' ? choice.type : null), current, (a, b) => { $('rankStatus').textContent = T().ranking(a, b); });
    if (!current()) return;
    if (!list.length) { $('rankStatus').textContent = T().nothing; return; }
    if (scope === 'all') list = list.filter((x, i) => list.findIndex((y) => db.weapons[y.index].type === db.weapons[x.index].type) === i);
    ranks = list;
    drawRanking();
  } catch (error) {
    if (current()) { console.error(error); $('rankStatus').textContent = T().failed; }
  }
}

function drawRanking() {
  const t = T(), rows = rankAll || rankScope === 'all' ? ranks : ranks.slice(0, 10);
  $('rankStatus').hidden = true;
  $('rankScope').replaceChildren(
    pressed(t.oneType(typeName(choice.type)), null, rankScope === 'type', () => drawRankingFor('type')),
    pressed(t.everyType, null, rankScope === 'all', () => drawRankingFor('all')));
  $('rankNote').hidden = rankScope !== 'all';
  $('rankNote').textContent = t.bowguns;
  $('ranking').replaceChildren(...rows.map((x, i) => {
    const w = db.weapons[x.index], style = db.combos[w.type].styles.length && x.style ? styleName(w.type, x.style) : '';
    return el('li', {}, el('button', { type: 'button', 'aria-current': String(x.index === shown?.index), onclick: () => { choice.type = w.type; choice.weapon = String(x.index); const keep = ranks; fillChoices(); find().then(() => {}); ranks = keep; drawRanking(); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } },
      el('span', { textContent: i + 1 }),
      el('span', {}, rankScope === 'all' ? `${typeName(w.type)}: ${setName(w.set)}` : setName(w.set), el('small', { textContent: [w.ele && (t.elements[w.ele] ?? w.ele), style].filter(Boolean).join(' · ') })),
      el('span', { textContent: number(x.damage) })));
  }));
  $('rankMore').hidden = rows.length === ranks.length;
  $('rankMore').textContent = t.more(ranks.length);
}

/* ------------------------------------------------------------------ */
/* Choices                                                             */
/* ------------------------------------------------------------------ */

const SELECTS = ['type', 'weapon', 'grade', 'level', 'sc', 'monster', 'armorGrade', 'counters'];
const CHECKS = ['eventGear', 'events', 'group', 'poison', 'paralysis'];
const range = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + (to > from ? i : -i));

function fillChoices() {
  const t = T(), byName = (a, b) => a.text.localeCompare(b.text, settings.lang);
  const fill = (id, nodes) => { $(id).replaceChildren(...nodes); $(id).value = String(choice[id]); };
  fill('type', db.types.map((x) => new Option(say(x.name), x.key)));
  const list = db.weapons.map((w, index) => ({ w, index })).filter(({ w }) => w.type === choice.type);
  const groups = new Map();
  for (const { w, index } of list) groups.set(w.ele, [...(groups.get(w.ele) ?? []), new Option(setName(w.set), index)]);
  fill('weapon', [new Option(t.best(weaponsOf(choice.type).length), 'best'), ...[...groups].map(([e, l]) => el('optgroup', { label: e ? t.elements[e] ?? e : t.none }, ...l.sort(byName)))]);
  fill('grade', range(10, 1).map((g) => new Option(g, g)));
  fill('level', range(5, 1).map((l) => new Option(l, l)));
  fill('sc', range(20, 0).map((l) => new Option(t.styleLevel(l), l)));
  fill('monster', [new Option(t.anyMonster, ''), ...db.monsters.map((m) => new Option(say(m.name), m.key)).sort(byName)]);
  fill('armorGrade', range(10, 1).map((g) => new Option(g, g)));
  fill('counters', [0, 3, 5, 8, 12].map((n) => new Option(n, n)));
  CHECKS.forEach((id) => { $(id).checked = choice[id]; });
  const w = db.weapons[choice.weapon];
  $('scField').hidden = !!w && !w.sc;
  $('leftOut').textContent = skillsLeftOut(db, effects).map(say).join(settings.lang === 'ja' ? '、' : ', ');
  $('updated').textContent = t.updated(db.updated);
}

function changed(id) {
  choice[id] = CHECKS.includes(id) ? $(id).checked : ['type', 'weapon', 'monster'].includes(id) ? $(id).value : Number($(id).value);
  if (id === 'type') { choice.weapon = 'best'; rankScope = 'type'; }
  if (id === 'eventGear' && choice.weapon !== 'best' && !weaponsOf(choice.type).includes(Number(choice.weapon))) choice.weapon = 'best';
  fillChoices();
  find();
}

/** Anything saved that the page no longer knows goes back to its default. */
function tidy() {
  for (const k of Object.keys(DEFAULTS)) if (typeof choice[k] !== typeof DEFAULTS[k]) choice[k] = DEFAULTS[k];
  for (const k of ['exclude', 'stones']) if (!Array.isArray(choice[k])) choice[k] = [];
  if (!db.types.some((t) => t.key === choice.type)) choice.type = DEFAULTS.type;
  if (db.weapons[choice.weapon]?.type !== choice.type) choice.weapon = 'best';
  if (!db.monsters.some((m) => m.key === choice.monster)) choice.monster = '';
  if (!['full', 'low'].includes(choice.health)) choice.health = 'full';
  for (const [k, lo, hi] of [['grade', 1, 10], ['level', 1, 5], ['sc', 0, 20], ['armorGrade', 1, 10]]) if (!(Number.isInteger(choice[k]) && choice[k] >= lo && choice[k] <= hi)) choice[k] = DEFAULTS[k];
  if (![0, 3, 5, 8, 12].includes(choice.counters)) choice.counters = 5;
}

const json = async (path) => { const r = await fetch(new URL(path, import.meta.url)); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); };
const loadJapanese = async () => { if (settings.lang === 'ja' && !Object.keys(japanese).length) japanese = await json('../data/names-ja.json').catch(() => ({})); };

(async () => {
  try {
    [db, effects] = await Promise.all([json('../data/mhn.json'), json('../data/effects.json'), loadJapanese()]);
  } catch (error) {
    console.error(error);
    return finish(T().failed, true);
  }
  tidy();
  fillChoices();
  [...SELECTS, ...CHECKS].forEach((id) => $(id).addEventListener('change', () => changed(id)));
  $('choices').addEventListener('submit', (e) => e.preventDefault());
  $('rankBox').addEventListener('toggle', () => { if ($('rankBox').open && !ranks.length) drawRankingFor(rankScope); });
  $('rankMore').addEventListener('click', () => { rankAll = true; drawRanking(); });
  document.addEventListener('site-settings', async () => { await loadJapanese(); fillChoices(); drawAnswer(); drawRanking(); });
  find();
})();
