/* Best build search, off the page's own thread.
 * In:  {id, index, options, effort}, or with `count` for the best builds of one style
 * Out: {id, index, results: [summary per style]} or {id, error}
 */
import { loadEngine, createFinder } from './build-engine.js';
import { evaluate, levelsAt } from './build-model.js';

let db = null;
const get = async (path) => {
  const r = await fetch(new URL(path, import.meta.url));
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r;
};
const ready = (async () => {
  const [data, effects, wasm] = await Promise.all([
    get('../data/mhn.json').then((r) => r.json()), get('../data/effects.json').then((r) => r.json()), get('./engine.wasm').then((r) => r.arrayBuffer())]);
  db = data;
  return createFinder(data, effects, await loadEngine(wasm));
})();
ready.catch(() => {}); // reported with the first question

/* The skills that raise a status weapon's build-up, by the same steps, and those that raise damage while the status lasts. */
const BUILD_UP = { poison: '毒屬性強化', paralysis: '麻痺屬性強化', sleep: '睡眠攻擊強化', blast: '爆破屬性強化' }, STEPS = [0, 50, 75, 100, 125, 150];
const EXPLOITS = ['追擊【毒】', '追擊【麻痺】'];

function status(r, damage, armorGrade) {
  const ele = db.weapons[r.weapon].ele, id = (key) => db.skills.findIndex((s) => s.key === key), out = {};
  if (BUILD_UP[ele]) {
    const want = id(BUILD_UP[ele]), all = [...r.weaponLevels, ...r.pieces.flatMap((p) => [...levelsAt(p.piece.skills, armorGrade), ...p.stones.map((s) => [s, 1])])];
    out.buildUp = r.values.ele + STEPS[Math.min(5, all.reduce((n, [s, l]) => n + (s === want ? l : 0), 0))];
  }
  const without = new Map([...r.levels].filter(([s]) => !EXPLOITS.includes(db.skills[s].key)));
  if (without.size < r.levels.size) out.exploit = damage - evaluate(db, r.context, r.values, r.rotation, r.stance, without).damage;
  return out;
}

/** Only what the page shows: plain numbers and names. */
function summary(r, armorGrade) {
  const e = evaluate(db, r.context, r.values, r.rotation, r.stance, r.levels);
  return {
    weapon: r.weapon, style: r.style, damage: r.damage, stance: r.stance, bonuses: r.values.choices,
    pieces: r.pieces.map((p) => ({ part: p.part, set: p.piece.set, stones: p.stones })),
    levels: [...r.levels].filter(([s]) => r.context.local.has(s)),
    own: r.weaponLevels.map(([s]) => s), parts: e.parts, moves: e.moves, status: status(r, e.damage, armorGrade),
    combo: r.rotation.main.name, counter: r.rotation.counter && { name: r.rotation.counter.name, count: r.rotation.counter.count, limited: r.rotation.counter.limited }, special: r.rotation.special.name,
    specials: e.specials, noFill: e.noFill, attack: e.attack, element: e.element, affinity: e.affinity,
  };
}

self.onmessage = async ({ data: { id, index, options, effort, count } }) => {
  try {
    const finder = await ready;
    const results = count ? finder.builds(index, options, count) : finder.find(index, options, effort);
    self.postMessage({ id, index, results: effort ? results.map((r) => summary(r, options.armorGrade)) : results.map((r) => ({ style: r.style, damage: r.damage })) });
  } catch (error) {
    self.postMessage({ id, index, error: String(error?.message ?? error) });
  }
};
