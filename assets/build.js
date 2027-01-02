import { settings, icon } from './site.js';
import { CHOICES, remember } from './storage.js';
import { combobox, narrow } from './combobox.js';
import { TEXT } from './build-text.js';
import { PARTS, SITUATIONAL, levelsAt, partTimeSkills, skillsLeftOut, softSpots } from './build-model.js';

const $ = (id) => document.getElementById(id);
const KEY = CHOICES.build;
const DEFAULTS = {
  pickBy: 'monster',
  type: 'shield-sword', element: '', weapon: '', from: '', count: 5, grade: 10, level: 5, sc: 20, monster: '', armorGrade: 0, armorCanFollow: true, counters: 5,
  eventGear: true, driftstones: true, events: false, situational: false, group: false, poison: false, paralysis: false, health: 'full', exclude: [], skillsOut: [], want: {}, uptime: {},
};
const QUICK = ['鎖定', '矢面的覺悟', '防禦強化', '穿眼', '破壞王【尾巴】', '跳躍鐵人'];
const LOCK_ON = '鎖定', GAZE = '穿眼';
const COVERED = { kiri: 'thunder', nami: 'water' };
const choice = { ...structuredClone(DEFAULTS), ...read() };
let visiting = null;
let db, effects, japanese = {};
const COUNTS = [3, 5, 10, 20];
let shown = null;
const DAMAGE_ELEMENTS = ['fire', 'water', 'thunder', 'ice', 'dragon'];
const NO_ELEMENT = 'none';
let ranks = [], rankType = null, rankElement = '', rankAll = false;
const rankedType = () => rankType ?? (choice.weapon ? choice.type : '');
let styleWish = null;
let gearSet = '';

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') ?? {};
    return !saved.armorCanFollow && saved.armorGrade === 10 && saved.grade === 10 ? { ...saved, armorGrade: 0 } : saved;
  } catch { return {}; }
}
function save() {
  if (visiting === null) return remember(KEY, JSON.stringify(choice));
  const w = db.weapons[picked()];
  visiting = sharedChoices();
  history.replaceState(null, '', `#${w ? keyOf(w) : ''}?${visiting}`);
}

const NOT_SHARED = ['pickBy', 'type', 'element', 'weapon', 'from', 'armorCanFollow'];
const ALWAYS_SHARED = ['grade', 'level', 'sc'];
const nameInLink = (key) => skillOf(key).kind ?? key;
const keyInLink = (name) => db.skills.find((s) => s.kind === name || s.key === name)?.key;
const withoutStyle = (link) => link.replace(/&?style=\d/, '');
function sharedChoices() {
  const link = new URLSearchParams();
  for (const [key, usual] of Object.entries(DEFAULTS)) {
    const value = choice[key];
    if (NOT_SHARED.includes(key) || (!ALWAYS_SHARED.includes(key) && JSON.stringify(value) === JSON.stringify(usual))) continue;
    if (key === 'skillsOut') link.set(key, value.map(nameInLink).join(','));
    else if (Array.isArray(value)) link.set(key, value.join(','));
    else if (typeof value === 'object') link.set(key, Object.entries(value).map(([skill, n]) => `${nameInLink(skill)}:${n}`).join(','));
    else link.set(key, typeof value === 'boolean' ? Number(value) : value);
  }
  const style = shown?.style ?? styleWish;
  if (Number.isInteger(style)) link.set('style', style);
  return link.toString().replaceAll('%2C', ',').replaceAll('%3A', ':');
}
function choicesFrom(link) {
  const given = new URLSearchParams(link), out = {};
  for (const [key, usual] of Object.entries(DEFAULTS)) {
    const text = given.get(key);
    if (text === null || NOT_SHARED.includes(key)) continue;
    const parts = text.split(',').filter(Boolean);
    if (key === 'skillsOut') out[key] = parts.map(keyInLink).filter(Boolean);
    else if (Array.isArray(usual)) out[key] = parts;
    else if (typeof usual === 'object') out[key] = Object.fromEntries(parts.map((part) => part.split(':')).map(([name, n]) => [keyInLink(name), Number(n)]).filter(([skill]) => skill));
    else out[key] = typeof usual === 'boolean' ? text === '1' : typeof usual === 'number' ? Number(text) : text;
  }
  return out;
}
function takeChoices(from) {
  Object.assign(choice, structuredClone(DEFAULTS), from);
  tidy();
}
function readAddress() {
  const [weapon, ...rest] = location.hash.slice(1).split('?');
  let name = weapon;
  try { name = decodeURIComponent(weapon); } catch { name = weapon; }
  return { weapon: name.toLowerCase(), link: rest.length ? rest.join('?') : null };
}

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
    pool[i].onerror = () => {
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
    grade: choice.grade, level: choice.level, sc: choice.sc, monster: choice.monster, armorGrade: armorGrade(), hp,
    driftstones: choice.driftstones, events: choice.events, ignore: ignored(), group: choice.group, exclude: [...choice.exclude, ...events], skillsOut: choice.skillsOut, want: choice.want, uptime: choice.uptime,
    teamAilments: ['poison', 'paralysis'].filter((a) => choice[a]), pace: { counters: choice.counters },
  };
}

const armorGrade = () => choice.armorGrade || choice.grade;
const weaponKey = (w) => `weapon:${w.type}:${w.set}`;
const skillOf = (key) => db.skills.find((s) => s.key === key);
const unwanted = (w) => (choice.skillsOut.length ? levelsAt(w.skills, choice.grade, w.sc ? choice.sc : 0).map(([s]) => db.skills[s]).filter((s) => choice.skillsOut.includes(s.key)) : []);
const keyOf = (w) => `${w.type}:${w.set}`;
const picked = () => { const { weapon } = readAddress(); return weapon ? db.weapons.findIndex((w) => keyOf(w) === weapon) : -1; };
const go = (w) => { location.hash = `${w ? keyOf(w) : ''}${visiting === null ? '' : `?${withoutStyle(visiting)}`}`; };
const firstGrade = (w) => Math.floor(w.atk.findIndex((n) => n > 0) / 5) + 1;
const weaponsOf = (type) => db.weapons.map((w, i) => i).filter((i) => {
  const w = db.weapons[i];
  return (!type || w.type === type) && (choice.eventGear || !db.sets.find((s) => s.key === w.set)?.event) && w.atk[(choice.grade - 1) * 5 + choice.level - 1] > 0
    && !choice.exclude.includes(weaponKey(w)) && !unwanted(w).length;
});

let scores = new Map(), scoresFor = '', sorted = '';
function scoresUnder(o) {
  const key = JSON.stringify(o);
  if (key !== scoresFor) { scoresFor = key; scores = new Map(); sorted = ''; }
  return scores;
}

async function rank(list, current, progress) {
  const groups = new Map();
  for (const i of list) { const k = `${db.weapons[i].type}|${db.weapons[i].ele}`; groups.set(k, [...(groups.get(k) ?? []), i]); }
  const queue = [...groups.values()].sort((a, b) => b.length - a.length), o = options(), known = scoresUnder(o), out = [];
  const run = async (n) => {
    for (let group = queue.shift(); group; group = queue.shift()) for (const index of group) {
      if (!current()) return;
      if (!known.has(index)) known.set(index, top(await ask(n, index, o, 0)));
      const best = known.get(index);
      if (best) out.push({ index, ...best });
      if (current()) progress(out.length, list.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)) }, (_, n) => run(n)));
  return out.sort((a, b) => b.damage - a.damage);
}

let turn = 0;
const top = (results) => results.reduce((a, b) => (b.damage > (a?.damage ?? 0) ? b : a), null);

async function find() {
  const mine = ++turn, hp = health(), current = () => mine === turn, index = picked(), hadBuilds = !!shown;
  save();
  ranks = [];
  drawRanking();
  if (index < 0) { if ($('rankBox').open) startRanking(); return; }
  $('result').setAttribute('aria-busy', 'true');
  $('sheetResult').textContent = '…';
  message(T().searching);
  try {
    if (!(db.weapons[index].atk[(choice.grade - 1) * 5 + choice.level - 1] > 0)) return finish(T().notForged(firstGrade(db.weapons[index])));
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
    if ($('rankBox').open && !ranks.length) startRanking();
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
  const w = db.weapons[picked()], first = w && firstGrade(w);
  if (w && text === T().notForged(first)) buttons.push(el('button', { type: 'button', className: 'button', textContent: T().useGrade(first), onclick: () => { choice.grade = first; again(); } }));
  if (text === T().nothing) buttons.push(el('button', { type: 'button', className: 'button', 'data-sheet': 'optionsSheet' }, icon('settings'), T().change));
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
  if (outRows().length) out.push(...leftOutList());

  if (results.length > 1) out.push(el('div', { className: 'switch', role: 'group' }, ...results.map((x) => pressed(styleName(w.type, x.style), number(x.damage), x.style === style, () => switchTo(() => { shown.style = styleWish = x.style; })))));
  const twin = at(choice.health === 'full' ? 'low' : 'full');
  if (healthMatters() && (!twin || Math.abs(twin - at(choice.health)) > 1)) out.push(el('div', { className: 'switch', role: 'group' }, ...['full', 'low'].map((hp) => pressed(t.healthShort[hp], at(hp) ? number(at(hp)) : '…', hp === choice.health, () => { if (hp === choice.health) return; if (byHealth[hp]) switchTo(() => { choice.health = hp; fillUptimes(); ranks = []; if ($('rankBox').open) startRanking(); else drawRanking(); }); else { choice.health = hp; again(); } }))));

  const howMany = el('div', { className: 'count' }, el('p', { id: 'countName', textContent: t.howMany }),
    el('div', { className: 'switch', role: 'group', 'aria-labelledby': 'countName' }, ...COUNTS.map((n) => pressed(String(n), null, n === choice.count, () => { choice.count = n; save(); drawAnswer(); }))));

  const notes = [], warnings = [];
  if (choice.want[GAZE]) notes.push(t.gaze);
  if (unwanted(w).length) notes.push(t.ownSkill(unwanted(w).map((s) => say(s.name))));
  const quiet = levelsAt(w.skills, choice.grade, w.sc ? choice.sc : 0).map(([s]) => db.skills[s]).filter((s) => ignored().includes(s.key));
  if (quiet.length) notes.push(t.ownSituational(quiet.map((s) => say(s.name))));
  if (w.partial) notes.push(t.partial);
  if (w.sc === 'unknown' && choice.sc) notes.push(t.noBonus);
  if (w.suspect?.includes((choice.grade - 1) * 5 + choice.level - 1)) notes.push(t.suspect);
  const monster = db.monsters.find((m) => m.key === choice.monster);
  if (monster && DAMAGE_ELEMENTS.includes(w.ele) && !monster.weak[w.ele]) warnings.push(t.notWeak(say(monster.name), t.elements[w.ele]));
  if (w.ele === 'dragon' && COVERED[monster?.key] && monster.weak.dragon) warnings.push(t.coated(say(monster.name), COVERED[monster.key]));
  if (w.sc && choice.sc >= 5 && !db.combos[w.type].styles.length) notes.push(t.stylesUnknown(db.types.find((x) => x.key === w.type).styles.map(say)));
  const list = builds.slice(0, choice.count);
  if (list.length < choice.count) notes.push(t.onlySome(list.length));

  out.unshift(...warnings.map((text) => el('p', { className: 'note warning' }, icon('info'), text)));
  out.push(el('div', { className: 'basis' }, el('p', { textContent: t.damage(armorGrade(), w.sc ? choice.sc : 0, choice.driftstones) }),
    el('button', { type: 'button', className: 'button share', 'data-at': 'share', onclick: share }, icon('links'), t.share)), el('ol', { className: 'builds' }, ...list.map((r, i) => {
    const open = i === shown.open, away = Math.round((1 - r.damage / builds[0].damage) * 1000) / 10;
    return el('li', { className: open ? 'open' : '' },
      el('button', { type: 'button', className: 'build', 'aria-expanded': String(open), onclick: () => { shown.open = open ? -1 : i; drawAnswer(); } },
        el('span', { className: 'place', textContent: i + 1 }),
        el('span', { className: 'worn' }, ...r.pieces.map((p, k) => el('span', { className: p.set === builds[0].pieces[k].set ? '' : 'other' }, icon(`p-${p.part}`), el('span', { className: 'unseen', textContent: t.parts[p.part] }), setName(p.set)))),
        el('span', { className: 'worth' }, el('b', { className: 'number', textContent: number(r.damage) }), i ? el('small', { textContent: away ? `−${away}%` : t.same }) : null),
        icon('down', 'icon turn')),
      open ? details(r, w) : null);
  })));
  out.push(howMany);
  if (!outRows().length) out.push(...leftOutList());
  out.push(...notes.map((n) => el('p', { className: 'note', textContent: n })));

  const controls = () => [...$('answer').querySelectorAll('button, summary')], place = controls().indexOf(document.activeElement), from = document.activeElement?.className, mark = document.activeElement?.dataset?.at;
  $('answer').replaceChildren(...out);
  $('answer').hidden = false;
  const same = mark && $('answer').querySelector(`[data-at="${CSS.escape(mark)}"]`);
  if (same) same.focus({ preventScroll: true });
  else if (place >= 0) (controls()[place]?.className === from ? controls()[place] : controls().find((x) => x.className === from))?.focus({ preventScroll: true });
}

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
        el('li', { textContent: `${t.stats} ${Math.round(r.attack).toLocaleString()}, ${r.element ? `${t.element} ${Math.round(r.element).toLocaleString()}, ` : ''}${t.affinity} ${Math.round(r.affinity * 100)}%` }))),
    calculationOf(r, w));
}

const BLUNT = ['hammer', 'hunting-horn'], RANGED = ['bow', 'light-gun', 'heavy-gun'];
function monsterFacts(w, percent) {
  const t = T(), words = t.calculation, monster = db.monsters.find((m) => m.key === choice.monster), element = DAMAGE_ELEMENTS.includes(w.ele) ? t.elements[w.ele] : null;
  const part = percent(softSpots(db, monster)[BLUNT.includes(w.type) ? 1 : RANGED.includes(w.type) ? 2 : 0]);
  if (monster) return words.against(say(monster.name), part, !!monster.soft, element, percent((monster.weak[w.ele] ?? 0) / 100));
  const elder = Math.max(0, ...db.monsters.filter((m) => m.elder).map((m) => m.weak[w.ele] ?? 0));
  return words.noMonster(part, element, elder > 100 ? percent(elder / 100) : null);
}

function calculationOf(r, w) {
  const t = T(), words = t.calculation, c = r.calculation;
  if (!words || !c) return null;
  const whole = (n) => Math.round(n).toLocaleString(settings.lang), tenth = (n) => (Math.round(n * 10) / 10).toLocaleString(settings.lang), hundredth = (n) => (Math.round(n * 100) / 100).toLocaleString(settings.lang);
  const signed = (text) => text.replace('-', '−'), points = (n) => signed(whole(n) === '-0' ? '0' : whole(n)), percent = (n) => signed(`${tenth(n * 100)}%`);
  const skillAt = (id) => `${say(db.skills[id].name)} ${Math.min(r.levels.find(([s]) => s === id)?.[1] ?? 0, db.skills[id].max) || ''}`.trim();
  const whyOf = (name, row) => {
    if (row.name === 'hits') return `${c.element ? `(${points(c.attack.total)} + ${points(c.element.total)})` : points(c.attack.total)} × ${points(c.hits.total)} ÷ 100`;
    if (row.affinity) return `${percent(row.affinity)} × ${percent(row.extra)}`;
    if (row.each) {
      const each = tenth(row.listed ?? row.each), part = row.part && Math.abs(row.part - 1) > 0.005 ? ` × ${hundredth(row.part)}` : '';
      return `${row.name === 'combo' ? words.perSecond(tenth(row.times), each) : `${tenth(row.times)} × ${each}`}${part}`;
    }
    if (row.name === 'weakness') return `× ${percent(row.percent)}`;
    return row.percent === undefined ? '' : `${row.percent > 0 ? '+' : ''}${percent(row.percent)}`;
  };
  const about = (name) => words.about[name === 'sum' && c.element ? 'sumElement' : name];
  const step = (name) => {
    const { rows, total } = c[name], show = ['affinity', 'critical'].includes(name) ? percent : points;
    return el('section', { className: 'step' }, el('h3', {}, words.steps[name], el('b', { className: 'number', textContent: show(total) })),
      about(name) ? el('p', { textContent: about(name) }) : null,
      rows.length > 1 || name === 'sum' ? el('ul', {}, ...rows.map((row) => el('li', {}, el('span', { textContent: row.name ? (name === 'sum' && t.from[row.name]) || words.rows[row.name] : skillAt(row.skill) }), el('span', { className: 'why', textContent: whyOf(name, row) }), el('span', { textContent: show(row.value) })))) : null);
  };
  return el('details', { className: 'calculation', open: !!$('answer').querySelector('.calculation')?.open }, fold('calculator', words.title),
    el('p', { textContent: words.intro }),
    words.against ? el('p', { className: 'assumed', textContent: monsterFacts(w, percent) }) : null,
    ...['sum', 'attack', 'element', 'hits', 'affinity', 'critical', 'shells'].filter((name) => c[name]?.rows.length).map(step),
    c.indirect.length ? el('section', { className: 'step' }, el('h3', { textContent: words.also }), el('ul', { className: 'also' }, ...c.indirect.map((x) => el('li', {}, el('span', { textContent: skillAt(x.skill) }), el('span', { className: 'why', textContent: words.indirect[x.why] }))))) : null);
}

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

let rankTurn = 0;
async function startRanking() {
  const mine = ++rankTurn, search = turn, current = () => mine === rankTurn && search === turn, type = rankedType();
  $('ranking').style.minHeight = `${$('ranking').offsetHeight}px`;
  ranks = [];
  rankAll = false;
  drawRanking();
  $('rankStatus').hidden = false;
  try {
    let list = await rank(weaponsOf(type).filter((i) => !rankElement || db.weapons[i].ele === rankElement), current, (a, b) => { $('rankStatus').textContent = T().ranking(a, b); });
    if (!current()) return;
    $('ranking').style.minHeight = '';
    if (!list.length) { $('rankStatus').textContent = T().nothing; return; }
    if (!type) list = list.filter((x, i) => list.findIndex((y) => db.weapons[y.index].type === db.weapons[x.index].type) === i);
    ranks = list;
    drawRanking();
  } catch (error) {
    if (current()) { console.error(error); $('ranking').style.minHeight = ''; $('rankStatus').textContent = T().failed; }
  }
}

function drawRankChoices() {
  const t = T(), type = rankedType(), monster = db.monsters.find((m) => m.key === choice.monster), focus = document.activeElement?.dataset?.rank;
  const button = (key, name, on, pick, ...inside) => el('button', { type: 'button', 'data-rank': key, title: name, 'aria-label': name, 'aria-pressed': String(on), onclick: () => { pick(); startRanking(); } }, ...inside);
  $('rankTypes').replaceChildren(button('type:', t.everyType, !type, () => { rankType = ''; }, t.all),
    ...db.types.map(({ key }) => button(`type:${key}`, typeName(key), type === key, () => { rankType = key; if (picked() < 0) { choice.type = key; save(); drawPicker(); } }, icon(`w-${key}`))));
  $('rankElement').replaceChildren(...['', ...DAMAGE_ELEMENTS].map((e) => button(`element:${e}`, e ? t.elements[e] : t.anyElement, rankElement === e, () => { rankElement = e; if (picked() < 0) { choice.element = e; save(); drawPicker(); } }, e ? t.elements[e] : t.anyElement)));
  $('rankTitle').textContent = t.rankTitle(type && typeName(type), rankElement && t.elements[rankElement], monster && say(monster.name));
  if (focus !== undefined) $('rankBox').querySelector(`[data-rank="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}

function drawRanking() {
  const t = T(), type = rankedType(), rows = rankAll || !type ? ranks : ranks.slice(0, 10);
  $('rankStatus').hidden = true;
  drawRankChoices();
  $('rankNote').hidden = !!type;
  $('rankNote').textContent = t.bowguns;
  $('ranking').replaceChildren(...rows.map((x, i) => {
    const w = db.weapons[x.index], style = x.style ? styleName(w.type, x.style) : '', element = w.ele && (t.elements[w.ele] ?? w.ele);
    return el('li', {}, el('button', { type: 'button', 'aria-current': String(x.index === picked()), onclick: () => { go(w); scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); } },
      el('span', { textContent: i + 1 }),
      el('span', {}, type ? setName(w.set) : `${typeName(w.type)}: ${setName(w.set)}`, el('small', { textContent: [element, style].filter(Boolean).join(', ') })),
      el('span', { textContent: number(x.damage) })));
  }));
  $('rankMore').hidden = rows.length === ranks.length;
  $('rankMore').textContent = t.more(ranks.length);
}

const CHECKS = ['eventGear', 'driftstones', 'events', 'situational', 'group', 'poison', 'paralysis'];
const range = (from, to) => Array.from({ length: Math.abs(to - from) + 1 }, (_, i) => from + (to > from ? i : -i));

function weaponSets() {
  const t = T(), has = new Set(db.weapons.map((w) => w.set));
  return db.sets.filter((s) => has.has(s.key) && (choice.eventGear || !s.event))
    .map((s) => { const hunted = db.monsters.some((m) => m.key === s.key); return { value: s.key, text: say(s.name), also: [s.name, ...db.weapons.filter((w) => w.set === s.key && w.name).map((w) => `${w.name} ${say(w.name)}`)].join(' '), hunted, group: hunted ? t.monsters : t.otherGear }; })
    .sort((a, b) => b.hunted - a.hunted || a.text.localeCompare(b.text, settings.lang));
}

function withGroups(list, grouped, row) {
  const rows = [];
  let group;
  for (const s of list) {
    if (grouped && s.group !== group) { group = s.group; rows.push(el('li', { className: 'combo-group', textContent: group })); }
    rows.push(row(s));
  }
  return rows.length ? rows : [el('li', { className: 'combo-none', textContent: T().noMatch })];
}

function fillLeft(rows) {
  const focus = document.activeElement?.dataset?.left, place = $('monsterList').scrollTop;
  $('monsterList').replaceChildren(...rows);
  $('monsterList').scrollTop = place;
  if (focus) $('monsterList').querySelector(`[data-left="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
const leftButton = (key, on, pick, ...inside) => el('li', {}, el('button', { type: 'button', 'data-left': key, 'aria-pressed': String(on), onclick: () => { pick(); save(); drawPicker(); $('weaponList').scrollTop = 0; showWeaponsBelow(); } }, ...inside));
function showWeaponsBelow() {
  const [left, right] = document.querySelectorAll('.pane');
  if (right.offsetTop > left.offsetTop) right.scrollIntoView({ block: 'center' });
}

function weaponFacts(w, damage) {
  const t = T(), atk = w.atk[(choice.grade - 1) * 5 + choice.level - 1];
  return [w.ele ? t.elements[w.ele] ?? w.ele : t.none, damage ? t.damageOf(number(damage)) : atk > 0 ? `${t.stats} ${atk.toLocaleString()}` : t.fromGrade(firstGrade(w))].join(', ');
}
const weaponButton = (w, name, image, damage) => el('li', {}, el('button', { type: 'button', className: w.atk[(choice.grade - 1) * 5 + choice.level - 1] > 0 ? '' : 'later', 'aria-current': String(keyOf(w) === choice.weapon), onclick: () => { choice.from = w.set; go(w); } }, image, el('span', {}, el('b', { textContent: name }), el('small', { textContent: weaponFacts(w, damage) }), w.name ? el('span', { className: 'called', textContent: say(w.name) }) : null)));

const elementOf = (w) => w.ele ?? NO_ELEMENT;
const elementName = (key) => (key === NO_ELEMENT ? T().none : T().elements[key]);
const inElementOrder = (weapons) => { const has = new Set(weapons.map(elementOf)); return [...Object.keys(TEXT.en.elements), NO_ELEMENT].filter((e) => has.has(e)); };

function rankWhatIsPicked(element) {
  const wanted = DAMAGE_ELEMENTS.includes(element) ? element : '';
  if (rankType === choice.type && rankElement === wanted) return;
  rankType = choice.type;
  rankElement = wanted;
  if ($('rankBox').open) startRanking(); else { ranks = []; drawRanking(); }
}

let sorting = '';
async function sortByDamage(key, list) {
  if (sorting === key) return;
  sorting = key;
  const filled = scores;
  try {
    await rank(list, () => sorting === key && picked() < 0, () => {});
  } catch (error) {
    console.error(error);
  }
  if (sorting !== key) return;
  sorting = '';
  if (picked() >= 0) return;
  sorted = scores === filled ? key : '';
  drawPicker();
}

function drawWeaponsByElement(typed) {
  const t = T(), sets = new Map(weaponSets().map((s) => [s.value, s])), made = db.weapons.filter((w) => w.type === choice.type && sets.has(w.set));
  const elements = inElementOrder(made), element = elements.includes(choice.element) ? choice.element : '';
  const at = [...$('pickElement').children].indexOf(document.activeElement);
  $('pickElement').replaceChildren(...['', ...elements].map((e) => pressed(!e ? t.anyElement : e === NO_ELEMENT ? t.noElement : elementName(e), null, e === element, () => { choice.element = e; save(); rankWhatIsPicked(e); drawPicker(); $('weaponList').scrollTop = 0; })));
  $('pickElement').children[at]?.focus({ preventScroll: true });
  fillLeft(db.types.map(({ key }) => leftButton(key, key === choice.type, () => { choice.type = key; rankWhatIsPicked(choice.element); }, icon(`w-${key}`), typeName(key))));
  const known = scoresUnder(options()), key = `${choice.type}|${element}|${scoresFor}`, ready = sorted === key;
  const wanted = made.filter((w) => !element || elementOf(w) === element).map((w) => ({ w, damage: known.get(db.weapons.indexOf(w))?.damage ?? 0 }));
  const foe = db.monsters.find((m) => m.key === choice.monster), heading = wanted.some((x) => x.damage) ? t.strongest(foe && say(foe.name)) : t.monsters;
  const rows = wanted.map(({ w, damage }) => ({ ...sets.get(w.set), also: [db.sets.find((s) => s.key === w.set).name, w.name, w.name && say(w.name)].filter(Boolean).join(' '), w, damage, group: heading })).sort((a, b) => b.damage - a.damage || b.hunted - a.hunted || a.text.localeCompare(b.text, settings.lang));
  $('weaponList').replaceChildren(...withGroups(narrow(rows, typed), true, (s) => weaponButton(s.w, s.text, null, s.damage)));
  $('weaponList').setAttribute('aria-busy', String(!ready));
  if (ready || picked() >= 0) return;
  const shownNow = new Set(wanted.map(({ w }) => db.weapons.indexOf(w)));
  sortByDamage(key, weaponsOf(choice.type).filter((i) => shownNow.has(i)));
}

function visitingNote(also) {
  const t = T(), w = db.weapons[picked()];
  return el('p', { className: `note visiting ${also}` }, t.visiting, el('button', { type: 'button', textContent: t.useMine, onclick: () => { location.hash = w ? keyOf(w) : ''; } }));
}
function drawPickNotes(byWeapon) {
  const t = T(), lost = readAddress().weapon && picked() < 0;
  for (const old of $('pick').querySelectorAll('.pick-note')) old.remove();
  if (lost) $('pickBy').before(el('p', { className: 'note warning pick-note', role: 'status' }, icon('info'), t.lostLink));
  if (visiting !== null) $('pickTitle').after(visitingNote('pick-note'));
  if (!byWeapon) $('pickBy').after(el('p', { className: 'note pick-note', textContent: t.pickHint }));
}

function drawPicker() {
  const t = T(), byWeapon = choice.pickBy === 'weapon', filter = $('monsterFilter'), typed = filter.value.trim();
  const at = [...$('pickBy').children].indexOf(document.activeElement);
  $('pickBy').replaceChildren(...['monster', 'weapon'].map((by) => pressed(t.pickBy[by], null, choice.pickBy === by, () => { choice.pickBy = by; filter.value = ''; save(); drawPicker(); showPicked(); })));
  $('pickBy').children[at]?.focus({ preventScroll: true });
  drawPickNotes(byWeapon);
  filter.placeholder = t.findMonster;
  const pane = $(byWeapon ? 'weaponList' : 'monsterList').parentElement;
  if (filter.parentElement !== pane) pane.prepend(filter);
  $('weaponsOf').hidden = byWeapon;
  $('pickElement').hidden = !byWeapon;
  if (byWeapon) {
    drawWeaponsByElement(typed);
    return;
  }
  const all = weaponSets(), found = narrow(all, filter.value);
  if (!all.some((s) => s.value === choice.from)) choice.from = all[0].value;
  const from = found.some((s) => s.value === choice.from) || !found.length ? choice.from : found[0].value;
  fillLeft(withGroups(found, !typed, (s) => leftButton(s.value, s.value === from, () => { choice.from = s.value; }, s.text)));
  $('weaponsOf').textContent = setName(from);
  const weapons = db.types.flatMap((type) => db.weapons.filter((w) => w.set === from && w.type === type.key)), elements = inElementOrder(weapons);
  const byElement = elements.flatMap((e) => weapons.filter((w) => elementOf(w) === e).map((w) => ({ w, group: elementName(e) })));
  $('weaponList').setAttribute('aria-busy', 'false');
  $('weaponList').replaceChildren(...withGroups(byElement, elements.length > 1, ({ w }) => weaponButton(w, typeName(w.type), icon(`w-${w.type}`))));
}
function showPicked() {
  for (const node of [$('monsterList').querySelector('[aria-pressed=true]'), $('weaponList').querySelector('[aria-current=true]')]) {
    if (node) { const list = node.closest('ul'); list.scrollTop = node.parentElement.offsetTop - list.clientHeight / 2; }
  }
}

function drawWeapon() {
  const t = T(), w = db.weapons[picked()];
  if (!w) return;
  $('weaponBar').replaceChildren(icon(`w-${w.type}`), el('div', {}, el('h2', { textContent: `${setName(w.set)} ${typeName(w.type)}` }), el('p', { textContent: [w.ele ? t.elements[w.ele] ?? w.ele : t.none, w.name && say(w.name)].filter(Boolean).join(', ') })),
    el('button', { type: 'button', className: 'button', textContent: t.changeWeapon, onclick: () => go(null) }));
  $('weaponBar').parentElement.querySelector('.visiting')?.remove();
  if (visiting !== null) $('weaponBar').after(visitingNote(''));
}

function tell(text) {
  message(text);
  setTimeout(() => { if ($('status').textContent === text) message(''); }, 3000);
}
async function share() {
  const address = new URL(location.href), t = T();
  address.hash = `${keyOf(db.weapons[picked()])}?${sharedChoices()}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title: document.title, url: address.href }); return; } catch (error) { if (error.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(address.href);
    tell(t.copied);
  } catch {
    location.hash = address.hash;
    tell(t.inAddress);
  }
}

function route() {
  const { weapon, link } = readAddress(), exists = picked() >= 0;
  let style = null;
  if ((exists || !weapon) && link !== null) {
    if (link !== visiting) {
      if (visiting === null || withoutStyle(link) !== withoutStyle(visiting)) takeChoices(choicesFrom(link));
      const given = new URLSearchParams(link).get('style');
      style = given === null ? null : Number(given);
      shown = null;
    }
    visiting = link;
  } else if (visiting !== null) {
    visiting = null;
    takeChoices(read());
    shown = null;
  }
  const w = db.weapons[picked()], moved = $('made').hidden !== !w;
  if (w) Object.assign(choice, { weapon: keyOf(w), type: w.type, from: w.set });
  if (picked() !== shown?.index) { turn++; shown = styleWish = null; $('answer').hidden = true; }
  styleWish = style ?? styleWish;
  $('pick').hidden = !!w;
  $('made').hidden = !w;
  if (w && rankType) rankType = w.type;
  again();
  if (!w) showPicked();
  if (moved) scrollTo(0, 0);
}

function fillChoices() {
  const t = T();
  for (const [id, items] of Object.entries(NUMBERS)) boxes[id].show(textOf(items(), choice[id]));
  CHECKS.forEach((id) => { $(id).checked = choice[id]; });
  $('eventsField').hidden = !choice.driftstones;
  const names = (list) => list.map(say).join(settings.lang === 'ja' ? '、' : ', ');
  $('situationalList').textContent = situationalNames();
  drawPicker();
  drawWeapon();
  fillWishes();
  const w = db.weapons[picked()];
  $('scField').hidden = !!w && !w.sc;
  const reasons = (rows) => rows.map(([who, why]) => el('li', {}, el('b', { textContent: who }), why));
  const asleep = ignored().map((k) => skillOf(k).name);
  $('partly').replaceChildren(...reasons(Object.entries(t.partly).map(([key, where]) => [say(skillOf(key).name), where])));
  $('leftOut').replaceChildren(...reasons([...(asleep.length ? [{ reason: 'situational', names: asleep }] : []), ...skillsLeftOut(db, effects)].map((g) => [names(g.names), t.why[g.reason]])));
}

function leaveOutSkill(key) {
  if (!choice.skillsOut.includes(key)) choice.skillsOut.push(key);
  delete choice.want[key];
  if (key === LOCK_ON) delete choice.want[GAZE];
}
function require(key, level) {
  if (!level) {
    delete choice.want[key];
    if (key === LOCK_ON) delete choice.want[GAZE];
    return;
  }
  choice.want[key] = level;
  choice.skillsOut = choice.skillsOut.filter((k) => k !== key);
  if (key === GAZE && !choice.want[LOCK_ON]) require(LOCK_ON, 1);
}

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
  const found = new Set([...PARTS.flatMap((p) => db.armor[p].flatMap((a) => a.skills.map((k) => k.s))), ...(choice.driftstones ? db.driftstones.filter((d) => choice.events || !d.event) : []).flatMap((d) => d.skills)]);
  const item = (s, group) => ({ value: s.key, text: say(s.name), also: s.name, group });
  return [...first.filter((k) => !without(k)).map((k) => item(skillOf(k), T().oftenAsked)), ...db.skills.filter((s, i) => found.has(i) && !without(s.key) && !first.includes(s.key)).map((s) => item(s, first.length ? T().allSkills : undefined)).sort(byName)];
};
const boxes = {};
const levelItems = (from, to, text = String) => range(from, to).map((value) => ({ value, text: text(value), also: String(value) }));
const textOf = (items, value) => items.find((x) => x.value === value).text;
const NUMBERS = {
  grade: () => levelItems(10, 1),
  level: () => levelItems(5, 1),
  sc: () => levelItems(20, 0, T().styleLevel),
  armorGrade: () => [{ value: 0, text: T().sameGrade }, ...levelItems(10, 1)],
  counters: () => Object.entries(T().counters).map(([n, often]) => ({ value: Number(n), text: `${n} · ${often}` })),
};
const noMatch = () => T().noMatch;

function numberBox(label, items, value, pick) {
  const input = el('input', { type: 'text', inputMode: 'numeric', 'aria-label': label }), box = el('div', {}, input);
  combobox(input, { none: noMatch, items: () => items, pick }).show(textOf(items, value));
  return box;
}

function buildBoxes() {
  const none = noMatch, named = (x) => ({ value: x.key, text: say(x.name), also: x.name });
  boxes.want = combobox($('wantMore'), { none, items: () => skillItems((k) => choice.want[k], QUICK), pick: (key) => { require(key, skillOf(key).max); again(); } });
  boxes.out = combobox($('skillOut'), { none, items: () => skillItems((k) => choice.skillsOut.includes(k)), pick: (key) => { leaveOutSkill(key); again(); } });
  boxes.gear = combobox($('gearSet'), { none, items: () => db.sets.map(named).sort(byName), pick: (key) => { gearSet = key; fillWishes(); } });
  boxes.monster = combobox($('monster'), { none, items: () => [{ value: '', text: T().anyMonster }, ...db.monsters.map(named).sort(byName)], pick: (key) => { choice.monster = key; again(); } });
  for (const [id, items] of Object.entries(NUMBERS)) boxes[id] = combobox($(id), { none, items, pick: (value) => { choice[id] = value; again(); } });
}

function fillWishes() {
  const t = T(), name = (key) => say(skillOf(key).name);
  const chip = (label, title, remove, extra) => el('li', {}, el('span', { textContent: label }), extra, el('button', { type: 'button', title, 'aria-label': title, onclick: () => { remove(); again(); } }, icon('close')));
  $('wantMore').placeholder = t.addSkill;
  $('skillOut').placeholder = t.typeSkill;
  $('gearSet').placeholder = t.findMonster;
  boxes.gear.show(gearSet ? setName(gearSet) : '');
  boxes.monster.show(choice.monster ? say(db.monsters.find((m) => m.key === choice.monster).name) : t.anyMonster);
  $('monster').classList.toggle('chosen-one', !!choice.monster);
  $('monster').parentElement.querySelector('.clear')?.remove();
  if (choice.monster) $('monster').after(el('button', { type: 'button', className: 'clear', title: t.noTarget, 'aria-label': t.noTarget, onclick: () => { choice.monster = ''; again(); } }, icon('close')));
  $('wantList').replaceChildren(...Object.entries(choice.want).map(([key, level]) => {
    if (skillOf(key).max === 1) return chip(name(key), t.stop(name(key)), () => require(key, 0));
    const levels = numberBox(t.skillLevel(name(key)), levelItems(skillOf(key).max, 1), level, (l) => { require(key, l); again(); });
    return chip(name(key), t.stop(name(key)), () => require(key, 0), levels);
  }));
  fillGearParts();
  fillUptimes();
  $('outList').replaceChildren(...outRows().map(([label, remove]) => chip(label, t.back(label), remove)));
}

function partTime() {
  const w = db.weapons[picked()] ?? { type: choice.type, ele: null };
  return partTimeSkills(db, effects, w, db.monsters.find((m) => m.key === choice.monster) ?? null, health(), ['poison', 'paralysis'].filter((a) => choice[a])).filter((s) => !ignored().includes(s.key));
}

function fillUptimes() {
  const t = T();
  $('uptimeList').replaceChildren(...partTime().map(({ key, preset, never }) => {
    const name = say(skillOf(key).name), own = choice.uptime[key];
    if (never) return el('li', { className: 'never' }, el('span', { textContent: name }), el('span', { textContent: t.never(never, t.elements[never] ?? '') }));
    const shares = [{ value: '', text: t.preset(preset) }, ...range(20, 0).map((n) => ({ value: n * 5, text: n ? `${n * 5}%` : t.off, also: String(n * 5) }))];
    const list = numberBox(t.uptimeOf(name), shares, own ?? '', (share) => { if (share === '') delete choice.uptime[key]; else choice.uptime[key] = share; again(); });
    return el('li', { className: own === undefined ? '' : 'changed' }, el('span', { textContent: name }), list);
  }));
  $('uptimeReset').hidden = !Object.keys(choice.uptime).length;
}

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
  choice[id] = $(id).checked;
  again();
}

function tidy() {
  for (const k of Object.keys(DEFAULTS)) if (typeof choice[k] !== typeof DEFAULTS[k]) choice[k] = DEFAULTS[k];
  for (const k of ['exclude', 'skillsOut']) if (!Array.isArray(choice[k])) choice[k] = [];
  delete choice.stones;
  const pieces = new Set([...db.sets.flatMap((s) => armorOf(s.key)), ...db.weapons.map(weaponKey)]);
  choice.exclude = choice.exclude.filter((k) => pieces.has(k));
  choice.skillsOut = choice.skillsOut.filter(skillOf);
  choice.uptime = Object.fromEntries(Object.entries(choice.uptime && !Array.isArray(choice.uptime) ? choice.uptime : {}).filter(([k, n]) => effects.skills[k] && skillOf(k) && Number.isInteger(n) && n >= 0 && n <= 100));
  choice.want = Object.fromEntries(Object.entries(choice.want && !Array.isArray(choice.want) ? choice.want : {}).filter(([k, l]) => skillOf(k) && Number.isInteger(l) && l >= 1 && l <= skillOf(k).max));
  if (!db.types.some((t) => t.key === choice.type)) choice.type = DEFAULTS.type;
  if (!db.weapons.some((w) => keyOf(w) === choice.weapon)) choice.weapon = '';
  if (!['monster', 'weapon'].includes(choice.pickBy)) choice.pickBy = DEFAULTS.pickBy;
  if (!['', NO_ELEMENT, ...Object.keys(TEXT.en.elements)].includes(choice.element)) choice.element = '';
  if (!COUNTS.includes(choice.count)) choice.count = DEFAULTS.count;
  if (!db.monsters.some((m) => m.key === choice.monster)) choice.monster = '';
  if (!['full', 'low'].includes(choice.health)) choice.health = 'full';
  for (const [k, lo, hi] of [['grade', 1, 10], ['level', 1, 5], ['sc', 0, 20], ['armorGrade', 0, 10]]) if (!(Number.isInteger(choice[k]) && choice[k] >= lo && choice[k] <= hi)) choice[k] = DEFAULTS[k];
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
  CHECKS.forEach((id) => $(id).addEventListener('change', () => changed(id)));
  $('uptimeReset').addEventListener('click', () => { choice.uptime = {}; again(); });
  $('monsterFilter').addEventListener('input', drawPicker);
  $('monsterFilter').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('weaponList').querySelector('button')?.focus(); });
  addEventListener('hashchange', route);
  for (const link of document.querySelectorAll('a[href^="moves.html"]')) link.addEventListener('click', () => { const w = db.weapons[picked()]; link.href = w ? `moves.html#${w.type}/${location.hash.slice(1)}` : 'moves.html'; });
  $('choices').addEventListener('submit', (e) => e.preventDefault());
  $('rankBox').addEventListener('toggle', () => { if ($('rankBox').open && !ranks.length) startRanking(); });
  $('rankMore').addEventListener('click', () => { rankAll = true; drawRanking(); });
  document.addEventListener('site-settings', async () => { await loadJapanese(); fillChoices(); drawAnswer(); drawRanking(); });
})();
