/* Best build page: the choices, the workers and the answer.
 * The numbers come from build-worker.js. Text reaches the page through textContent only.
 */
import { settings, icon } from './site.js';
import { combobox, narrow } from './combobox.js';
import { TEXT } from './build-text.js';
import { PARTS, SITUATIONAL, levelsAt, partTimeSkills, skillsLeftOut } from './build-model.js';

const $ = (id) => document.getElementById(id);
const KEY = 'mhn-helper:build';
const DEFAULTS = {
  type: 'shield-sword', weapon: '', from: '', count: 5, grade: 10, level: 5, sc: 20, monster: '', armorGrade: 10, counters: 5,
  eventGear: true, driftstones: true, events: false, situational: false, group: false, poison: false, paralysis: false, health: 'full', exclude: [], skillsOut: [], want: {}, uptime: {}, // weapon: "type:set"; from: the monster open in the picker; exclude: "part:set", or "weapon:type:set"
};
/* One-level skills that change how a hunt is played. They come first in the list of skills to ask for. */
const QUICK = ['鎖定', '矢面的覺悟', '防禦強化', '穿眼', '破壞王【尾巴】', '跳躍鐵人'];
const LOCK_ON = '鎖定', GAZE = '穿眼';
const choice = { ...DEFAULTS, ...read() };
let db, effects, japanese = {};
const COUNTS = [3, 5, 10, 20];
let shown = null; // {index, byHealth: {full, low}: the best set of each style, lists: {"health|style": builds}, style, open: which build is unfolded}
let ranks = [], rankScope = 'type', rankAll = false;
let styleWish = null; // the style chosen by hand; otherwise the best one is shown
let gearSet = ''; // the monster whose gear is being left out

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
const ask = (i, index, options, effort, count) => new Promise((resolve, reject) => {
  const id = ++nextId;
  worker(i);
  waiting.set(id, { resolve, reject, worker: i });
  pool[i].postMessage({ id, index, options, effort, count });
});

const ignored = () => (choice.situational ? [] : SITUATIONAL.filter((k) => !choice.want[k]));
const healthMatters = () => ignored().length < SITUATIONAL.length;
const health = () => (healthMatters() ? choice.health : 'full');

function options(hp = health()) {
  const events = choice.eventGear ? [] : db.sets.filter((s) => s.event).flatMap((s) => PARTS.map((p) => `${p}:${s.key}`));
  return {
    grade: choice.grade, level: choice.level, sc: choice.sc, monster: choice.monster, armorGrade: choice.armorGrade, hp,
    driftstones: choice.driftstones, events: choice.events, ignore: ignored(), group: choice.group, exclude: [...choice.exclude, ...events], skillsOut: choice.skillsOut, want: choice.want, uptime: choice.uptime,
    teamAilments: ['poison', 'paralysis'].filter((a) => choice[a]), pace: { counters: choice.counters },
  };
}

const weaponKey = (w) => `weapon:${w.type}:${w.set}`;
const skillOf = (key) => db.skills.find((s) => s.key === key);
/** Skills the hunter left out that the weapon itself has at this grade. */
const unwanted = (w) => (choice.skillsOut.length ? levelsAt(w.skills, choice.grade, w.sc ? choice.sc : 0).map(([s]) => db.skills[s]).filter((s) => choice.skillsOut.includes(s.key)) : []);
const keyOf = (w) => `${w.type}:${w.set}`;
/** The weapon in the address of the page, -1 while there is none. */
const picked = () => { const key = decodeURIComponent(location.hash.slice(1)); return key ? db.weapons.findIndex((w) => keyOf(w) === key) : -1; };
const go = (w) => { location.hash = w ? keyOf(w) : ''; };
const weaponsOf = (type) => db.weapons.map((w, i) => i).filter((i) => {
  const w = db.weapons[i];
  return (!type || w.type === type) && (choice.eventGear || !db.sets.find((s) => s.key === w.set)?.event) && w.atk[(choice.grade - 1) * 5 + choice.level - 1] > 0
    && !choice.exclude.includes(weaponKey(w)) && !unwanted(w).length;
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
  const mine = ++turn, hp = health(), current = () => mine === turn, index = picked(), hadBuilds = !!shown;
  save();
  ranks = [];
  drawRanking();
  if (index < 0) { if ($('rankBox').open) drawRankingFor(rankScope); return; }
  $('result').setAttribute('aria-busy', 'true');
  $('sheetResult').textContent = '…';
  message(T().searching);
  try {
    if (!(db.weapons[index].atk[(choice.grade - 1) * 5 + choice.level - 1] > 0)) return finish(T().notForged);
    const byHealth = { [hp]: await ask(0, index, options(hp), 1) };
    if (!current()) return;
    if (!byHealth[hp].length) return finish(T().nothing);
    const style = byHealth[hp].some((x) => x.style === styleWish) ? styleWish : top(byHealth[hp]).style;
    shown = { index, byHealth, lists: {}, style, open: 0 };
    await findBuilds();
    if (!current()) return;
    if (hadBuilds) {
      message(T().updatedNow);
      setTimeout(() => { if (current() && $('status').textContent === T().updatedNow) message(''); }, 2000);
    }
    if ($('rankBox').open && !ranks.length) drawRankingFor(rankScope);
    // what the other way to play would bring, once the answer is there
    if (!healthMatters()) return;
    const other = hp === 'full' ? 'low' : 'full', results = await ask(0, index, options(other), 1);
    if (current() && results.length) { byHealth[other] = results; drawAnswer(); }
  } catch (error) {
    if (!current()) return;
    console.error(error);
    finish(T().failed, true);
  }
}

const listKey = () => `${health()}|${shown.style}`;

/** The builds for the health and style on the page, all twenty at once, so that asking for more of them is instant. */
async function findBuilds() {
  const mine = shown, key = listKey();
  if (!mine.lists[key]) {
    $('result').setAttribute('aria-busy', 'true');
    message(T().searching);
    const list = await ask(0, mine.index, { ...options(), style: mine.style }, 1, Math.max(...COUNTS));
    if (mine !== shown) return;
    mine.lists[key] = list;
    if (key !== listKey()) return;
  }
  drawAnswer();
  finish('');
}
const switchTo = (change) => { change(); shown.open = 0; save(); findBuilds().catch((error) => { console.error(error); finish(T().failed, true); }); };

const leftOut = () => outRows().length;
const again = () => { fillChoices(); find(); };
const putBack = () => el('button', { type: 'button', className: 'button', textContent: T().putBack, onclick: () => { choice.exclude = []; choice.skillsOut = []; again(); } });
const reset = () => el('button', { type: 'button', className: 'button', textContent: T().reset, onclick: () => { choice.exclude = []; choice.skillsOut = []; choice.want = {}; again(); } });

function message(text, retry = false) {
  $('status').replaceChildren(text);
  $('status').hidden = !text;
  const buttons = [];
  if (text === T().nothing || text === T().notForged) buttons.push(el('button', { type: 'button', className: 'button', 'data-sheet': 'optionsSheet' }, icon('settings'), T().change));
  if (text === T().nothing && (leftOut() || Object.keys(choice.want).length)) buttons.push(reset());
  if (retry) buttons.push(el('button', { type: 'button', className: 'button', textContent: T().retry, onclick: () => location.reload() }));
  if (buttons.length) $('status').append(el('span', { className: 'buttons' }, ...buttons));
}
function finish(text, retry) {
  $('result').setAttribute('aria-busy', 'false');
  message(text, retry);
  $('answer').hidden = !!text;
  if (!text) return;
  shown = null;
  $('sheetResult').textContent = '–';
  if ($('rankBox').open) { drawRanking(); if (!retry) { $('rankStatus').textContent = text; $('rankStatus').hidden = false; } }
}

/* ------------------------------------------------------------------ */
/* Answer                                                              */
/* ------------------------------------------------------------------ */

/** The summary of a folded part, as in the page itself. */
const fold = (image, title) => el('summary', {}, icon(image), el('span', { className: 'name', textContent: title }), icon('down'));

let allOut = false, namesOpen = false;
const FEW = 6;
function leftOutList() {
  const t = T(), rows = outRows(), some = allOut ? rows : rows.slice(0, FEW);
  if (!rows.length && choice.situational) return [];
  const chip = (label, name, at, remove) => el('li', {}, label, el('button', { type: 'button', 'data-at': at, title: t.back(name), 'aria-label': t.back(name), onclick: () => { remove(); again(); } }, icon('close')));
  const list = some.map(([label, remove]) => chip(label, label, `out:${label}`, remove));
  if (rows.length > some.length) list.push(el('li', { className: 'more' }, el('button', { type: 'button', 'data-at': 'out-more', textContent: t.moreOut(rows.length - some.length), onclick: () => { allOut = true; drawAnswer(); } })));
  if (!choice.situational) {
    const names = el('button', { type: 'button', className: 'names', 'data-at': 'situational-names', 'aria-expanded': String(namesOpen), textContent: t.situational, onclick: () => { namesOpen = !namesOpen; drawAnswer(); } }, icon('down', 'icon turn'));
    list.push(chip(names, t.situational, 'situational', () => { choice.situational = true; }));
  }
  return [el('div', { className: 'left-out' }, el('p', { id: 'leftOutName', textContent: t.leftOut }), rows.length > 1 ? putBack() : null),
    el('ul', { className: 'chosen', 'aria-labelledby': 'leftOutName' }, ...list),
    namesOpen && !choice.situational ? el('p', { className: 'key wanted', textContent: situationalNames() }) : null].filter(Boolean);
}
const situationalNames = () => SITUATIONAL.map((k) => say(skillOf(k).name)).join(settings.lang === 'ja' ? '、' : ', ');

const pressed = (label, value, on, onclick) => el('button', { type: 'button', onclick, 'aria-pressed': String(on) }, label, value == null ? null : el('small', { textContent: value }));

function drawAnswer() {
  if (!shown) return;
  const t = T(), { index, byHealth, lists, style } = shown, w = db.weapons[index], results = byHealth[health()] ?? [], builds = lists[listKey()];
  if (!builds?.length) return;
  $('sheetResult').textContent = number(builds[0].damage);
  const at = (hp) => byHealth[hp] && (byHealth[hp].find((x) => x.style === style) ?? top(byHealth[hp])).damage;
  const out = [];

  const own = partTime().filter((s) => choice.uptime[s.key] !== undefined && !s.never).map((s) => `${say(skillOf(s.key).name)} ${choice.uptime[s.key] ? `${choice.uptime[s.key]}%` : t.off}`);
  if (own.length) out.push(el('p', { className: 'key wanted', textContent: t.uptimes(own) }));
  const team = ['poison', 'paralysis'].filter((a) => choice[a]);
  if (team.length) out.push(el('p', { className: 'key wanted', textContent: t.team(team) }));
  out.push(...leftOutList());

  if (results.length > 1) out.push(el('div', { className: 'switch', role: 'group' }, ...results.map((x) => pressed(styleName(w.type, x.style), number(x.damage), x.style === style, () => switchTo(() => { shown.style = styleWish = x.style; })))));
  // the choice of health is only worth showing if it changes the set
  const twin = at(choice.health === 'full' ? 'low' : 'full');
  if (healthMatters() && (!twin || Math.abs(twin - at(choice.health)) > 1)) out.push(el('div', { className: 'switch', role: 'group' }, ...['full', 'low'].map((hp) => pressed(t.healthShort[hp], at(hp) ? number(at(hp)) : '…', hp === choice.health, () => { if (hp === choice.health) return; if (byHealth[hp]) switchTo(() => { choice.health = hp; fillUptimes(); ranks = []; if ($('rankBox').open) drawRankingFor(rankScope); else drawRanking(); }); else { choice.health = hp; again(); } }))));

  out.push(el('div', { className: 'count' }, el('p', { id: 'countName', textContent: t.howMany }),
    el('div', { className: 'switch', role: 'group', 'aria-labelledby': 'countName' }, ...COUNTS.map((n) => pressed(String(n), null, n === choice.count, () => { choice.count = n; save(); drawAnswer(); })))));

  const notes = [];
  if (choice.want[GAZE]) notes.push(t.gaze);
  if (unwanted(w).length) notes.push(t.ownSkill(unwanted(w).map((s) => say(s.name))));
  const quiet = levelsAt(w.skills, choice.grade, w.sc ? choice.sc : 0).map(([s]) => db.skills[s]).filter((s) => ignored().includes(s.key));
  if (quiet.length) notes.push(t.ownSituational(quiet.map((s) => say(s.name))));
  if (w.partial) notes.push(t.partial);
  if (w.sc === 'unknown' && choice.sc) notes.push(t.noBonus);
  if (w.suspect?.includes((choice.grade - 1) * 5 + choice.level - 1)) notes.push(t.suspect);
  const monster = db.monsters.find((m) => m.key === choice.monster);
  if (monster && ['fire', 'water', 'thunder', 'ice', 'dragon'].includes(w.ele) && !monster.weak[w.ele]) notes.push(t.notWeak(say(monster.name), t.elements[w.ele]));
  if (style && !db.types.find((x) => x.key === w.type).stylesListed) notes.push(t.styleUnsure);
  const list = builds.slice(0, choice.count);
  if (list.length < choice.count) notes.push(t.onlySome(list.length));

  out.push(el('p', { className: 'key wanted', textContent: t.damage }), el('ol', { className: 'builds' }, ...list.map((r, i) => {
    const open = i === shown.open, away = Math.round((1 - r.damage / builds[0].damage) * 1000) / 10;
    return el('li', { className: open ? 'open' : '' },
      el('button', { type: 'button', className: 'build', 'aria-expanded': String(open), onclick: () => { shown.open = open ? -1 : i; drawAnswer(); } },
        el('span', { className: 'place', textContent: i + 1 }),
        el('span', { className: 'worn' }, ...r.pieces.map((p, k) => el('span', { className: p.set === builds[0].pieces[k].set ? '' : 'other' }, icon(`p-${p.part}`), el('span', { className: 'unseen', textContent: t.parts[p.part] }), setName(p.set)))),
        el('span', { className: 'worth' }, el('b', { className: 'number', textContent: number(r.damage) }), i ? el('small', { textContent: away ? `−${away}%` : t.same }) : null),
        icon('down', 'icon turn')),
      open ? details(r, w) : null);
  })));
  out.push(...notes.map((n) => el('p', { className: 'note', textContent: n })));

  // the controls are new ones after every change: keep the keyboard where it was
  const controls = () => [...$('answer').querySelectorAll('button, summary')], place = controls().indexOf(document.activeElement), from = document.activeElement?.className, mark = document.activeElement?.dataset?.at;
  $('answer').replaceChildren(...out);
  $('answer').hidden = false;
  const same = mark && $('answer').querySelector(`[data-at="${CSS.escape(mark)}"]`);
  if (same) same.focus({ preventScroll: true });
  else if (place >= 0) (controls()[place]?.className === from ? controls()[place] : controls().find((x) => x.className === from))?.focus({ preventScroll: true });
}

/** Everything about one build: the pieces with their stones, how to play it, its skills and its damage. */
function details(r, w) {
  const t = T(), skill = (id) => say(db.skills[id].name);
  const skip = (name, value) => el('button', { type: 'button', className: 'skip', title: t.leaveOut(name), 'aria-label': t.leaveOut(name), onclick: () => { choice.exclude.push(value); again(); } }, icon('exclude'));
  const line = (title, text) => el('li', {}, el('b', { textContent: title }), text);
  return el('div', { className: 'about' },
    el('ul', { className: 'gear' }, ...r.pieces.map((p) => el('li', {}, icon(`p-${p.part}`, 'icon piece'),
      el('span', {}, el('span', { className: 'unseen', textContent: t.parts[p.part] }), el('span', { className: 'set', textContent: setName(p.set) }), p.stones.length ? el('span', { className: 'stone', textContent: p.stones.map(skill).join(settings.lang === 'ja' ? '、' : ', ') }) : null),
      skip(`${setName(p.set)} ${t.parts[p.part]}`, `${p.part}:${p.set}`)))),
    el('p', { className: 'key' }, icon('exclude'), t.skipKey),
    r.parts.reflection > 0 ? el('p', { className: 'note', textContent: t.reflect }) : null,
    el('details', { className: 'has', open: !!$('answer').querySelector('.has')?.open }, fold('gem', t.skills),
      el('ul', { className: 'skills' }, ...r.levels.slice().sort((a, b) => b[1] - a[1]).map(([s, l]) => el('li', {}, `${skill(s)} `, el('b', { textContent: Math.min(l, db.skills[s].max) }),
      r.own.includes(s) ? null : el('button', { type: 'button', className: 'drop', title: t.dropSkill(skill(s)), 'aria-label': t.dropSkill(skill(s)), onclick: () => { leaveOutSkill(db.skills[s].key); again(); } }, icon('close')))))),
    breakdown(r, w),
    el('details', { className: 'how', open: !!$('answer').querySelector('.how')?.open }, fold('play', t.how),
      el('ul', { className: 'play' },
        el('li', {}, `${t.health[r.stance.hp]}${settings.lang === 'ja' ? '。' : ', '}${t.play[r.stance.play]}${settings.lang === 'ja' ? '。' : '.'}`),
        line(t.repeat, sayAll(r.combo, ' → ')),
        r.counter && line((r.counter.limited ? t.limitedMove : t.counterMove)(r.counter.count), sayAll(r.counter.name, ' → ')),
        r.noFill ? el('li', { textContent: t.noSpecial }) : line(t.special(r.specials.toFixed(1)), sayAll(r.special, ', ')),
        ...r.bonuses.map((b, i) => line(t.bonuses(10 + i * 5), t.bonus[b])),
        el('li', { textContent: `${t.stats} ${Math.round(r.attack).toLocaleString()}, ${r.element ? `${t.element} ${Math.round(r.element).toLocaleString()}, ` : ''}${t.affinity} ${Math.round(r.affinity * 100)}%` }))));
}

/** What the damage is made of. Losses are written as minus and drawn in their own colour. */
function breakdown(r, w) {
  const t = T(), percent = (x) => `${x < 0 ? '−' : ''}${(Math.abs(x) / r.damage * 100).toFixed(1)}%`;
  const rows = (names, values) => el('ul', { className: 'shares' }, ...Object.entries(names).filter(([k]) => Math.abs(values[k]) >= r.damage / 2000).map(([k, name]) => {
    const bar = el('span', { className: `bar ${k}` });
    bar.style.clipPath = `inset(0 ${100 - Math.min(100, Math.abs(values[k]) / r.damage * 100)}% 0 0 round 5px)`;
    return el('li', { 'data-part': k }, el('span', { className: 'label', textContent: name }), el('span', { className: 'track' }, bar), el('span', { className: 'share', textContent: percent(values[k]) }), el('span', { className: 'amount', textContent: (values[k] < 0 ? '−' : '') + number(Math.abs(values[k])) }));
  }));
  const exploit = db.skills.find((s, i) => ['追擊【毒】', '追擊【麻痺】'].includes(s.key) && r.levels.some(([id]) => id === i));
  return el('details', { id: 'breakdown', open: !!$('breakdown')?.open }, fold('chart', t.breakdown),
    rows(t.from, r.parts),
    r.status.exploit > 0 && exploit ? el('p', { className: 'exploit', textContent: t.exploit(say(exploit.name), number(r.status.exploit)) }) : null,
    r.status.buildUp ? el('p', { className: 'build-up', textContent: t.buildUp(t.elements[w.ele], r.status.buildUp) }) : null,
    el('h3', { textContent: t.byMove }), rows(t.moves, r.moves));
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
    return el('li', {}, el('button', { type: 'button', 'aria-current': String(x.index === picked()), onclick: () => { go(w); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } },
      el('span', { textContent: i + 1 }),
      el('span', {}, rankScope === 'all' ? `${typeName(w.type)}: ${setName(w.set)}` : setName(w.set), el('small', { textContent: [w.ele && (t.elements[w.ele] ?? w.ele), style].filter(Boolean).join(', ') })),
      el('span', { textContent: number(x.damage) })));
  }));
  $('rankMore').hidden = rows.length === ranks.length;
  $('rankMore').textContent = t.more(ranks.length);
}

/* ------------------------------------------------------------------ */
/* Choices                                                             */
/* ------------------------------------------------------------------ */

const SELECTS = ['grade', 'level', 'sc', 'armorGrade', 'counters'];
const CHECKS = ['eventGear', 'events', 'situational', 'group', 'poison', 'paralysis'];
const range = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + (to > from ? i : -i));

/** Every set of gear that has weapons: monsters first, the rest after them. */
function weaponSets() {
  const t = T(), has = new Set(db.weapons.map((w) => w.set));
  return db.sets.filter((s) => has.has(s.key) && (choice.eventGear || !s.event))
    .map((s) => { const hunted = db.monsters.some((m) => m.key === s.key); return { value: s.key, text: say(s.name), also: s.name, hunted, group: hunted ? t.monsters : t.otherGear }; })
    .sort((a, b) => b.hunted - a.hunted || a.text.localeCompare(b.text, settings.lang));
}

/** The picker: monsters on the left, and on the right only the weapons made from the one that is chosen. */
function drawPicker() {
  const t = T(), all = weaponSets(), found = narrow(all, $('monsterFilter').value), typed = $('monsterFilter').value.trim();
  if (!all.some((s) => s.value === choice.from)) choice.from = all[0].value;
  // what is typed leaves one monster at the top, so its weapons can already show
  const from = found.some((s) => s.value === choice.from) || !found.length ? choice.from : found[0].value;
  $('monsterFilter').placeholder = t.findMonster;
  const focus = document.activeElement?.dataset?.set, rows = [];
  let group;
  for (const s of found) {
    if (!typed && s.group !== group) { group = s.group; rows.push(el('li', { className: 'combo-group', textContent: group })); }
    rows.push(el('li', {}, el('button', { type: 'button', 'data-set': s.value, 'aria-pressed': String(s.value === from), textContent: s.text, onclick: () => { choice.from = s.value; save(); drawPicker(); $('weaponList').scrollTop = 0; } })));
  }
  if (!rows.length) rows.push(el('li', { className: 'combo-none', textContent: t.noMatch }));
  const place = $('monsterList').scrollTop;
  $('monsterList').replaceChildren(...rows);
  $('monsterList').scrollTop = place;
  if (focus) $('monsterList').querySelector(`[data-set="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  const i = (choice.grade - 1) * 5 + choice.level - 1;
  $('weaponsOf').textContent = setName(from);
  $('weaponList').replaceChildren(...db.types.flatMap((type) => db.weapons.filter((w) => w.set === from && w.type === type.key)).map((w) => el('li', {},
    el('button', { type: 'button', 'aria-current': String(keyOf(w) === choice.weapon), onclick: () => { choice.from = from; go(w); } }, icon(`w-${w.type}`),
      el('span', {}, el('b', { textContent: typeName(w.type) }), el('small', { textContent: [w.ele ? t.elements[w.ele] ?? w.ele : t.none, w.atk[i] > 0 ? `${t.stats} ${w.atk[i].toLocaleString()}` : null].filter(Boolean).join(', ') }))))));
}

/** The weapon the builds are for, with the way back to the picker. */
function drawWeapon() {
  const t = T(), w = db.weapons[picked()];
  if (!w) return;
  $('weaponBar').replaceChildren(icon(`w-${w.type}`), el('div', {}, el('h2', { textContent: `${setName(w.set)} ${typeName(w.type)}` }), el('p', { textContent: w.ele ? t.elements[w.ele] ?? w.ele : t.none })),
    el('button', { type: 'button', className: 'button', textContent: t.changeWeapon, onclick: () => go(null) }));
}

/** Shows the step that fits the address: the picker, or the builds of a weapon. */
function route() {
  const w = db.weapons[picked()], moved = $('made').hidden !== !w;
  if (w) Object.assign(choice, { weapon: keyOf(w), type: w.type, from: w.set });
  if (picked() !== shown?.index) { turn++; shown = styleWish = null; $('answer').hidden = true; }
  $('pick').hidden = !!w;
  $('made').hidden = !w;
  rankScope = choice.weapon ? 'type' : 'all';
  again();
  if (!w) $('monsterList').querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
  if (moved) scrollTo(0, 0);
}

function fillChoices() {
  const t = T();
  const fill = (id, nodes) => { $(id).replaceChildren(...nodes); $(id).value = String(choice[id]); };
  fill('grade', range(10, 1).map((g) => new Option(g, g)));
  fill('level', range(5, 1).map((l) => new Option(l, l)));
  fill('sc', range(20, 0).map((l) => new Option(t.styleLevel(l), l)));
  fill('armorGrade', range(10, 1).map((g) => new Option(g, g)));
  fill('counters', Object.entries(t.counters).map(([n, often]) => new Option(`${n} · ${often}`, n)));
  CHECKS.forEach((id) => { $(id).checked = choice[id]; });
  const at = [...$('driftstones').children].indexOf(document.activeElement);
  $('driftstones').replaceChildren(...[true, false].map((on, i) => pressed(t.driftstones[i], null, choice.driftstones === on, () => { choice.driftstones = on; again(); })));
  $('eventsField').hidden = !choice.driftstones;
  $('driftstones').children[at]?.focus({ preventScroll: true });
  const names = (list) => list.map(say).join(settings.lang === 'ja' ? '、' : ', ');
  $('situationalList').textContent = situationalNames();
  drawPicker();
  drawWeapon();
  fillWishes();
  const w = db.weapons[picked()];
  $('scField').hidden = !!w && !w.sc;
  $('leftOut').textContent = names([...ignored().map((k) => skillOf(k).name), ...skillsLeftOut(db, effects)]);
  $('updated').textContent = t.updated(db.updated);
}

/* What the set must have and must not have */

function leaveOutSkill(key) {
  if (!choice.skillsOut.includes(key)) choice.skillsOut.push(key);
  delete choice.want[key];
  if (key === LOCK_ON) delete choice.want[GAZE];
}
function require(key, level) {
  if (!level) {
    delete choice.want[key];
    if (key === LOCK_ON) delete choice.want[GAZE]; // it only works on a locked part
    return;
  }
  choice.want[key] = level;
  choice.skillsOut = choice.skillsOut.filter((k) => k !== key);
  if (key === GAZE && !choice.want[LOCK_ON]) require(LOCK_ON, 1);
}

/** What is left out, one row for each thing to put back: [label, function]. A whole set of armor is one row. */
function outRows() {
  const t = T(), rows = choice.skillsOut.map((key) => [say(skillOf(key).name), () => { choice.skillsOut = choice.skillsOut.filter((k) => k !== key); }]);
  const drop = (keys) => () => { choice.exclude = choice.exclude.filter((k) => !keys.includes(k)); };
  const sets = [...new Set(choice.exclude.filter((k) => !k.startsWith('weapon:')).map((k) => k.slice(k.indexOf(':') + 1)))];
  for (const set of sets) {
    const all = armorOf(set), own = all.filter((k) => choice.exclude.includes(k));
    if (own.length === all.length && all.length > 1) rows.push([`${setName(set)}: ${t.whole}`, drop(own)]);
    else own.forEach((k) => rows.push([`${setName(set)} ${t.parts[k.split(':')[0]]}`, drop([k])]));
  }
  for (const k of choice.exclude.filter((x) => x.startsWith('weapon:'))) { const [, type, set] = k.split(':'); rows.push([`${setName(set)} ${typeName(type)}`, drop([k])]); }
  return rows;
}
const armorOf = (set) => PARTS.filter((p) => db.armor[p].some((a) => a.set === set)).map((p) => `${p}:${set}`);

const byName = (a, b) => a.text.localeCompare(b.text, settings.lang);
const skillItems = (without, first = []) => {
  // only skills that some armor or driftstone gives
  const found = new Set([...PARTS.flatMap((p) => db.armor[p].flatMap((a) => a.skills.map((k) => k.s))), ...(choice.driftstones ? db.driftstones.filter((d) => choice.events || !d.event) : []).flatMap((d) => d.skills)]);
  const item = (s, group) => ({ value: s.key, text: say(s.name), also: s.name, group });
  return [...first.filter((k) => !without(k)).map((k) => item(skillOf(k), T().oftenAsked)), ...db.skills.filter((s, i) => found.has(i) && !without(s.key) && !first.includes(s.key)).map((s) => item(s, first.length ? T().allSkills : undefined)).sort(byName)];
};
const boxes = {};

/** The fields that narrow down their list while you type. */
function buildBoxes() {
  const none = () => T().noMatch, named = (x) => ({ value: x.key, text: say(x.name), also: x.name });
  boxes.want = combobox($('wantMore'), { none, items: () => skillItems((k) => choice.want[k], QUICK), pick: (key) => { require(key, skillOf(key).max); again(); } });
  boxes.out = combobox($('skillOut'), { none, items: () => skillItems((k) => choice.skillsOut.includes(k)), pick: (key) => { leaveOutSkill(key); again(); } });
  boxes.gear = combobox($('gearSet'), { none, items: () => db.sets.map(named).sort(byName), pick: (key) => { gearSet = key; fillWishes(); } });
  boxes.monster = combobox($('monster'), { none, items: () => [{ value: '', text: T().anyMonster }, ...db.monsters.map(named).sort(byName)], pick: (key) => { choice.monster = key; again(); } });
}

function fillWishes() {
  const t = T(), name = (key) => say(skillOf(key).name);
  const chip = (label, title, remove, extra) => el('li', {}, el('span', { textContent: label }), extra, el('button', { type: 'button', title, 'aria-label': title, onclick: () => { remove(); again(); } }, icon('close')));
  $('wantMore').placeholder = t.addSkill;
  $('skillOut').placeholder = t.typeSkill;
  $('gearSet').placeholder = t.findMonster;
  boxes.gear.show(gearSet ? setName(gearSet) : '');
  boxes.monster.show(choice.monster ? say(db.monsters.find((m) => m.key === choice.monster).name) : t.anyMonster);
  const focus = document.activeElement?.dataset?.want;
  $('wantList').replaceChildren(...Object.entries(choice.want).map(([key, level]) => {
    if (skillOf(key).max === 1) return chip(name(key), t.stop(name(key)), () => require(key, 0));
    const levels = el('select', { 'aria-label': t.skillLevel(name(key)), 'data-want': key }, ...range(skillOf(key).max, 1).map((l) => new Option(l, l)));
    levels.value = String(level);
    levels.addEventListener('change', () => { require(key, Number(levels.value)); again(); });
    return chip(name(key), t.stop(name(key)), () => require(key, 0), levels);
  }));
  if (focus) $('wantList').querySelector(`[data-want="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  fillGearParts();
  fillUptimes();
  $('outList').replaceChildren(...outRows().map(([label, remove]) => chip(label, t.back(label), remove)));
}

/** The skills that are not always active for the weapon on the page. */
function partTime() {
  const w = db.weapons[picked()] ?? { type: choice.type, ele: null };
  return partTimeSkills(db, effects, w, db.monsters.find((m) => m.key === choice.monster) ?? null, health(), ['poison', 'paralysis'].filter((a) => choice[a])).filter((s) => !ignored().includes(s.key));
}

/** Their percentages: a preset for each, which the hunter can change. */
function fillUptimes() {
  const t = T(), focus = document.activeElement?.dataset?.uptime;
  $('uptimeList').replaceChildren(...partTime().map(({ key, preset, never }) => {
    const name = say(skillOf(key).name), own = choice.uptime[key];
    if (never) return el('li', { className: 'never' }, el('span', { textContent: name }), el('span', { textContent: t.never(never, t.elements[never] ?? '') }));
    const list = el('select', { 'aria-label': t.uptimeOf(name), 'data-uptime': key }, new Option(t.preset(preset), ''), ...range(20, 0).map((n) => new Option(n ? `${n * 5}%` : t.off, n * 5)));
    list.value = own === undefined ? '' : String(own);
    list.addEventListener('change', () => { if (list.value === '') delete choice.uptime[key]; else choice.uptime[key] = Number(list.value); again(); });
    return el('li', { className: own === undefined ? '' : 'changed' }, el('span', { textContent: name }), list);
  }));
  $('uptimeReset').hidden = !Object.keys(choice.uptime).length;
  if (focus) $('uptimeList').querySelector(`[data-uptime="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

/** The pieces of the chosen monster, each a button that leaves it out or puts it back. */
function fillGearParts() {
  const t = T(), set = gearSet, all = set ? armorOf(set) : [], w = db.weapons.find((x) => x.set === set && x.type === choice.type);
  const out = (keys) => keys.every((k) => choice.exclude.includes(k));
  const button = (label, keys) => pressed(label, null, out(keys), () => {
    const back = out(keys);
    choice.exclude = [...choice.exclude.filter((k) => !keys.includes(k)), ...(back ? [] : keys)];
    again();
  });
  const nodes = [all.length > 1 && button(t.whole, all), ...all.map((k) => button(t.parts[k.split(':')[0]], [k])), w && button(t.weaponPart, [weaponKey(w)])].filter(Boolean);
  const at = [...$('gearParts').children].indexOf(document.activeElement);
  $('gearParts').replaceChildren(...nodes);
  $('gearParts').hidden = !nodes.length;
  nodes[at]?.focus({ preventScroll: true });
}

function changed(id) {
  choice[id] = CHECKS.includes(id) ? $(id).checked : Number($(id).value);
  again();
}

/** Anything saved that the page no longer knows goes back to its default. */
function tidy() {
  for (const k of Object.keys(DEFAULTS)) if (typeof choice[k] !== typeof DEFAULTS[k]) choice[k] = DEFAULTS[k];
  for (const k of ['exclude', 'skillsOut']) if (!Array.isArray(choice[k])) choice[k] = [];
  delete choice.stones; // an earlier version of the page saved it
  const pieces = new Set([...db.sets.flatMap((s) => armorOf(s.key)), ...db.weapons.map(weaponKey)]);
  choice.exclude = choice.exclude.filter((k) => pieces.has(k));
  choice.skillsOut = choice.skillsOut.filter(skillOf);
  choice.uptime = Object.fromEntries(Object.entries(choice.uptime && !Array.isArray(choice.uptime) ? choice.uptime : {}).filter(([k, n]) => effects.skills[k] && skillOf(k) && Number.isInteger(n) && n >= 0 && n <= 100));
  choice.want = Object.fromEntries(Object.entries(choice.want && !Array.isArray(choice.want) ? choice.want : {}).filter(([k, l]) => skillOf(k) && Number.isInteger(l) && l >= 1 && l <= skillOf(k).max));
  if (!db.types.some((t) => t.key === choice.type)) choice.type = DEFAULTS.type;
  if (!db.weapons.some((w) => keyOf(w) === choice.weapon)) choice.weapon = '';
  if (!COUNTS.includes(choice.count)) choice.count = DEFAULTS.count;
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
    $('loading').replaceChildren(T().failed, ' ', el('button', { type: 'button', className: 'button', textContent: T().retry, onclick: () => location.reload() }));
    return;
  }
  $('loading').hidden = true;
  tidy();
  buildBoxes();
  route();
  [...SELECTS, ...CHECKS].forEach((id) => $(id).addEventListener('change', () => changed(id)));
  $('uptimeReset').addEventListener('click', () => { choice.uptime = {}; again(); });
  $('monsterFilter').addEventListener('input', drawPicker);
  $('monsterFilter').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('weaponList').querySelector('button')?.focus(); });
  addEventListener('hashchange', route);
  $('choices').addEventListener('submit', (e) => e.preventDefault());
  $('rankBox').addEventListener('toggle', () => { if ($('rankBox').open && !ranks.length) drawRankingFor(rankScope); });
  $('rankMore').addEventListener('click', () => { rankAll = true; drawRanking(); });
  document.addEventListener('site-settings', async () => { await loadJapanese(); fillChoices(); drawAnswer(); drawRanking(); });
})();
