/* Runs the search in engine.wasm for one weapon at a time. Used by the worker and the tests. */
import { buildContext, packContext, packWeapon, unpack, weaponValues, rotations, stylesOf, levelsAt, playable } from './build-model.js';

export async function loadEngine(bytes) {
  const { instance } = await WebAssembly.instantiate(bytes, {});
  const { memory, input, context, best, list, score } = instance.exports;
  const write = (data) => { const at = input(data.length); new Float64Array(memory.buffer, at, data.length).set(data); return at; };
  return {
    context(data) { write(data); context(); },
    /** Damage of one set: a weapon from packWeapon, then stance, values, rotation, number of skills, and skill and level of each. For the tests. */
    score(data) { write(data); return score(); },
    /** The best sets that differ in armor: one Float64Array each, laid out like the answer of `best` without the last two numbers. */
    list(data, count) {
      const at = write(data), n = list(count), all = new Float64Array(memory.buffer, at, n).slice(), out = [];
      for (let i = 0; i < n; i += 10 + all[i + 9]) out.push(all.subarray(i, i + 10 + all[i + 9]));
      return out;
    },
    best(data, effort) { const at = write(data), n = best(effort); return n ? new Float64Array(memory.buffer, at, n).slice() : null; },
  };
}

/** @param options the choices on the page, see DEFAULTS in build.js */
export function createFinder(db, effects, engine) {
  let current = null, key = '';
  const idOf = new Map(db.skills.map((s, i) => [s.key, i])), ids = (keys) => new Set(keys.map((k) => idOf.get(k)));
  const contextFor = (weapon, o) => {
    const ctx = {
      type: weapon.type, ele: weapon.ele, ailment: weapon.ele, ailments: o.teamAilments ?? [], group: !!o.group, uptime: o.uptime ?? {},
      monster: o.monster ? db.monsters.find((m) => m.key === o.monster) : null, armorGrade: o.armorGrade, events: !!o.events, driftstones: o.driftstones !== false, ignore: new Set(o.ignore ?? []), hp: o.hp ?? 'any',
      exclude: new Set(o.exclude ?? []), skillsOut: ids(o.skillsOut ?? []), want: new Map(Object.entries(o.want ?? {}).map(([key, level]) => [idOf.get(key), level])), specialSeconds: o.pace?.specialSeconds,
    };
    const k = JSON.stringify([ctx, o.exclude, o.skillsOut, o.want, o.ignore]);
    if (k !== key) { current = buildContext(db, effects, ctx); engine.context(packContext(db, current)); key = k; }
    return current;
  };
  return {
    contextFor,
    /**
     * The best set found for each requested style: [{style, damage, stance, values, rotation, pieces, levels, ...}].
     * effort 0 is for ranking: fast, and quicker still when weapons of one type and element follow each other,
     * because each starts from the sets of those before it. effort 1 is for one weapon; its answer does not
     * depend on what was asked before.
     * gap: 0 = proven best, a fraction = proven to be within that, null = not proven. The search proves nothing,
     * so it is always null; `hits` of `runs` independent runs ended at this damage, which is evidence only.
     */
    find(index, o, effort) {
      return solve(index, o, (packed) => { const r = engine.best(packed, effort); return r ? [r] : []; }).map(({ raw, ...r }) => ({ ...r, gap: null, hits: raw[10 + raw[9]], runs: raw[11 + raw[9]] }));
    },
    /** The best sets for one style (o.style) that differ in armor, best first: at most `count`, in the form of `find`. */
    builds(index, o, count) {
      return solve(index, o, (packed) => engine.list(packed, count)).map(({ raw, ...r }) => r);
    },
  };

  function solve(index, o, run) {
    const weapon = db.weapons[index], sc = weapon.sc ? o.sc : 0;
    if (!(weapon.atk[(o.grade - 1) * 5 + o.level - 1] > 0)) return [];
    const context = contextFor(weapon, o);
    if (context.parts.some((p) => !p.length)) return [];
    const own = levelsAt(weapon.skills, o.grade, sc), values = weaponValues(db, weapon, o.grade, o.level, sc, o.fixed);
    return stylesOf(db, weapon, sc).filter((s) => o.style == null || o.style === s).flatMap((style) => {
      const rots = rotations(db, weapon, style, o.pace).filter((r) => context.stances.some((s) => playable(r, s)));
      if (!rots.length) return [];
      return run(packWeapon(context, own, values, rots)).map((raw) => ({ raw, weapon: index, style, context, weaponLevels: own, ...unpack(db, context, values, rots, raw, own) }));
    });
  }
}
