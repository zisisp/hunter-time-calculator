// Run with: node --test tools/build.test.mjs
// Compares the engine with the plain formula, and its search with trying everything.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PARTS, buildContext, evaluate, levelsAt, packContext, packWeapon, playable, rotations, stylesOf, unpack, weaponValues,
} from '../assets/build-model.js';
import { loadEngine, createFinder } from '../assets/build-engine.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url));
const db = JSON.parse(await read('data/mhn.json')), effects = JSON.parse(await read('data/effects.json'));
const engine = await loadEngine(await read('assets/engine.wasm'));
const OPTIONS = { grade: 10, level: 5, sc: 20, armorGrade: 10, events: false, hp: 'any' };

let seed = 1;
const random = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * n); };
const pick = (list) => list[random(list.length)];
const sample = (list, n) => { const rest = [...list], out = []; while (rest.length && out.length < n) out.push(rest.splice(random(rest.length), 1)[0]); return out; };
const near = (a, b, what) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${what}: ${a} is not ${b}`);

const contextOf = (weapon, more = {}) => buildContext(db, effects, {
  type: weapon.type, ele: weapon.ele, ailment: weapon.ele, ailments: [], group: false, monster: null, armorGrade: 10, events: true, hp: 'any', ...more,
});
const skill = (name) => db.skills.findIndex((s) => s.name === name);

/* One weapon of every type and element, and every type of weapon without published element values. */
const kinds = new Map();
db.weapons.forEach((w, i) => { if (w.atk[49] > 0) for (const k of [`${w.type} ${w.ele}`, w.partial && `${w.type} partial`]) if (k && !kinds.has(k)) kinds.set(k, i); });
const weapons = [...new Set(kinds.values())];

test('the engine and the plain formula agree on random sets', () => {
  const seen = { negative: 0, fierce: 0, capped: 0, noElement: 0, partial: 0, avidity: 0, weakness: 0 };
  let sets = 0;
  for (const index of weapons) {
    const w = db.weapons[index], monster = random(3) ? null : pick(db.monsters);
    const context = contextOf(w, { monster, group: !random(2), ailments: random(2) ? ['poison'] : [], specialSeconds: 3 + random(5) });
    engine.context(packContext(db, context));
    const style = pick(stylesOf(db, w, 20)), rots = rotations(db, w, style, { counters: random(8) });
    if (!rots.length) continue;
    // the game's own affinity stays within 50%, so add values that force every branch
    const values = [...weaponValues(db, w, 10, 5, 20).slice(0, 3)].flatMap((v) => [v, { ...v, crit: -70 }, { ...v, crit: 90 }]);
    const packed = packWeapon(context, [], values, rots);
    for (let n = 0; n < 60; n++, sets++) {
      const levels = new Map(sample(context.used, 1 + random(25)).map((id) => [id, 1 + random(7)]));
      const stance = random(context.stances.length), value = random(values.length), rotation = random(rots.length);
      const plain = evaluate(db, context, values[value], rots[rotation], context.stances[stance], levels);
      const list = [...levels].flatMap(([id, l]) => [context.local.get(id), l]);
      near(engine.score([...packed, stance, value, rotation, levels.size, ...list]), plain.damage, `${w.type} ${w.ele} set ${n}`);
      seen.negative += plain.affinity < 0;
      seen.fierce += plain.affinity < 0 && levels.has(skill('Critical Ferocity'));
      seen.capped += plain.affinity > 0.95;
      seen.noElement += !context.elemental;
      seen.partial += !!w.partial;
      seen.avidity += plain.noFill;
      seen.weakness += !!monster;
    }
  }
  assert.ok(sets > 3000, `only ${sets} sets`);
  for (const [what, n] of Object.entries(seen)) assert.ok(n > 20, `only ${n} sets with ${what}`);
});

test('the search finds what trying everything finds', () => {
  let traps = 0;
  for (let n = 0; n < 16; n++) {
    // the pieces are taken before the page drops any, so this also tests the reduction in the engine
    const w = db.weapons[pick(weapons)], context = contextOf(w, { keepAll: true, hp: pick(['full', 'hit', 'low']) });
    context.parts = context.parts.map((list) => sample(list, 3));
    context.stones = new Map(sample([...context.stones], 3));
    const own = levelsAt(w.skills, 10, 20), values = sample(weaponValues(db, w, 10, 5, 20), 2);
    const rots = sample(rotations(db, w, pick(stylesOf(db, w, 20))), 2);
    if (!rots.some((r) => context.stances.some((s) => playable(r, s)))) continue;

    let best = 0, plainBest = 0;
    const reckless = context.reckless, ids = [...context.stones.keys()];
    const tryAll = (part, slots, levels) => {
      if (part < 5) {
        for (const p of context.parts[part]) {
          const next = new Map(levels);
          p.skills.forEach(([s, l]) => next.set(s, (next.get(s) ?? 0) + l));
          tryAll(part + 1, slots + p.slots, next);
        }
        return;
      }
      for (let a = 0; a <= slots; a++) for (let b = 0; a + b <= slots; b++) for (let c = 0; a + b + c <= slots; c++) {
        // more than five of a kind never helps, and slots stay empty only when all kinds are full
        if (a > 5 || b > 5 || c > 5) continue;
        const all = new Map(levels);
        [a, b, c].forEach((l, i) => { if (l && ids[i] !== undefined) all.set(ids[i], (all.get(ids[i]) ?? 0) + l); });
        for (const stance of context.stances) {
          if (stance.play === 'evade' && all.get(reckless)) continue;
          for (const rot of rots) if (playable(rot, stance)) for (const v of values) {
            const d = evaluate(db, context, v, rot, stance, all).damage;
            if (d > best) best = d;
            if (!(a + b + c) && d > plainBest) plainBest = d;
          }
        }
      }
    };
    tryAll(0, 0, new Map(own));
    engine.context(packContext(db, context));
    const packed = packWeapon(context, own, values, rots);
    for (const effort of [0, 1]) {
      const r = engine.best(packed, effort);
      near(r[0], best, `${w.type} ${w.ele} case ${n} effort ${effort}`);
      const set = unpack(db, context, values, rots, r, own);
      near(evaluate(db, context, set.values, set.rotation, set.stance, set.levels).damage, best, 'the set that is returned');
    }
    traps += best > plainBest * 1.05;
  }
  assert.ok(traps > 5, 'the cases are too easy to say anything');
});

test('leaving out beaten pieces does not lower the best set', () => {
  for (const index of sample(weapons, 6)) {
    const w = db.weapons[index], own = levelsAt(w.skills, 10, 20), values = weaponValues(db, w, 10, 5, 20), rots = rotations(db, w, 0);
    const [short, full] = [false, true].map((keepAll) => {
      const context = contextOf(w, { keepAll });
      engine.context(packContext(db, context));
      return { damage: engine.best(packWeapon(context, own, values, rots), 1)[0], pieces: context.parts.flat().length };
    });
    assert.ok(short.pieces < full.pieces * 0.8);
    near(short.damage, full.damage, `${w.type} ${w.ele}`);
  }
});

test('every weapon has a way to fight in every style it can use', () => {
  for (const w of db.weapons) for (const style of stylesOf(db, w, 20)) {
    const list = rotations(db, w, style);
    assert.ok(list.length, `${w.set} ${w.type} ${style}`);
    for (const r of list) {
      assert.ok(r.main.rate > 0 && r.main.rate < 150 && r.special.mv > 0, `${w.set} ${w.type}: ${r.main.name}`);
      if (/^(Backstep|Evade)/.test(r.main.name)) assert.ok(!playable(r, { play: 'stand' }), `${r.main.name} dodges`);
    }
  }
});

test('one more blight never lowers the uptime of Resuscitate or Coalescence', () => {
  // the reduction and the choice of stones rely on it
  const data = packContext(db, contextOf(db.weapons[0]));
  for (const table of [data.slice(11, 27), data.slice(27, 43)]) for (let m = 0; m < 16; m++) for (let b = 0; b < 4; b++) assert.ok(table[m | 1 << b] >= table[m]);
});

test('the same question gets the same answer', async () => {
  const strip = (l) => l.map((r) => [r.style, r.damage, r.stance, r.values, r.rotation.main.name, r.pieces.map((p) => [p.piece.set, p.stones]), r.hits, r.runs]);
  const other = createFinder(db, effects, await loadEngine(await read('assets/engine.wasm')));
  const finder = createFinder(db, effects, engine), [a, b] = sample(weapons, 2);
  const first = strip(finder.find(a, OPTIONS, 1));
  finder.find(b, OPTIONS, 0);
  finder.find(a, OPTIONS, 0);
  assert.deepEqual(strip(finder.find(a, OPTIONS, 1)), first, 'one weapon, whatever came before');
  assert.deepEqual(strip(other.find(a, OPTIONS, 1)), first, 'a new engine');
  other.contextFor(db.weapons[b], OPTIONS);
  const order = [a, b];
  finder.contextFor(db.weapons[b], OPTIONS);
  for (const i of order) assert.deepEqual(strip(other.find(i, OPTIONS, 0)), strip(finder.find(i, OPTIONS, 0)), 'a ranking in the same order');
});

test('results fit the contract, whatever is excluded', () => {
  const finder = createFinder(db, effects, engine);
  for (const index of sample(weapons, 6)) {
    const [best] = finder.find(index, { ...OPTIONS, style: 0 }, 1);
    assert.equal(best.gap, null);
    assert.equal(best.pieces.length, 5);
    assert.ok(best.runs >= best.hits && best.pieces.every((p) => p.stones.length <= p.slots));
    near(evaluate(db, best.context, best.values, best.rotation, best.stance, best.levels).damage, best.damage, 'damage');
    // without one of the pieces it wears, it cannot get better
    const p = pick(best.pieces);
    const [less] = finder.find(index, { ...OPTIONS, style: 0, exclude: [`${p.part}:${p.piece.set}`] }, 1);
    assert.ok(less.damage <= best.damage * (1 + 1e-9), `${db.weapons[index].name} gets better without ${p.piece.set}`);
    // and a set of armor alone still works when every driftstone is excluded
    const [bare] = finder.find(index, { ...OPTIONS, style: 0, excludeStones: db.skills.map((_, i) => i) }, 0);
    assert.ok(bare.damage > 0 && bare.damage <= best.damage && bare.pieces.every((q) => !q.stones.length));
  }
  assert.equal(PARTS.length, 5);
});
