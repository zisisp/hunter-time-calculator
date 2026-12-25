/* Best build search, off the page's own thread.
 * In:  {id, index, options, effort}
 * Out: {id, index, results: [summary per style]} or {id, error}
 */
import { loadEngine, createFinder } from './build-engine.js';
import { evaluate } from './build-model.js';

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

/** Only what the page shows: plain numbers and names. */
function summary(r) {
  const e = evaluate(db, r.context, r.values, r.rotation, r.stance, r.levels);
  return {
    weapon: r.weapon, style: r.style, damage: r.damage, stance: r.stance, bonuses: r.values.choices,
    pieces: r.pieces.map((p) => ({ part: p.part, set: p.piece.set, stones: p.stones })),
    levels: [...r.levels].filter(([s]) => r.context.local.has(s)),
    combo: r.rotation.main.name, counter: r.rotation.counter && { name: r.rotation.counter.name, count: r.rotation.counter.count, limited: r.rotation.counter.limited }, special: r.rotation.special.name,
    specials: e.specials, noFill: e.noFill, attack: e.attack, element: e.element, affinity: e.affinity,
  };
}

self.onmessage = async ({ data: { id, index, options, effort } }) => {
  try {
    const finder = await ready;
    const results = finder.find(index, options, effort);
    self.postMessage({ id, index, results: effort ? results.map(summary) : results.map((r) => ({ style: r.style, damage: r.damage })) });
  } catch (error) {
    self.postMessage({ id, index, error: String(error?.message ?? error) });
  }
};
