import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { evaluate, rotations, stylesOf, weaponValues, buildContext, zonesOf, SUMS } from '../assets/build-model.js';
import { calculation } from '../assets/build-calculation.js';
import { TEXT } from '../assets/build-text.js';

const json = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url)));
const db = await json('data/mhn.json'), effects = await json('data/effects.json');
const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 1e-7 * Math.max(1, Math.abs(b)), `${what}: ${a} is not ${b}`);

let seed = 7;
const random = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * n); };

const kinds = new Map(db.weapons.filter((w) => w.atk[49] > 0).map((w) => [`${w.type} ${w.ele}`, w]));
const seen = { formulas: 0, names: new Set(), inSum: new Set(), reasons: new Set(), sums: new Set(), shown: new Set() };

test('every step of the calculation adds up to the number the damage is made of', () => {
  for (const [kind, w] of kinds) for (const monster of [null, db.monsters[random(db.monsters.length)]]) {
    const context = buildContext(db, effects, { type: w.type, ele: w.ele, ailment: w.ele, ailments: ['poison', 'paralysis'], group: true, monster, armorGrade: 10, events: true, hp: 'any' });
    const zones = zonesOf(db, context.ctx);
    for (const style of stylesOf(db, w, 20)) for (const rotation of rotations(db, w, style, { zones })) for (let n = 0; n < 6; n++) {
      const levels = new Map(context.used.filter(() => random(4) === 0).map((id) => [id, 1 + random(5)]));
      const values = { ...weaponValues(db, w, 10, 5, 20)[0], ...(n === 1 && { crit: -70 }), ...(n === 2 && { crit: 90 }) };
      const e = evaluate(db, context, values, rotation, context.stances[random(context.stances.length)], levels), c = calculation(values, rotation, e);
      near(c.attack.total, e.attack, `${kind} attack`);
      near(c.element?.total ?? 0, e.element, `${kind} element`);
      near(c.affinity.total, e.affinity, `${kind} affinity`);
      near((e.attack + e.element) * c.hits.total / 100, e.parts.attack + e.parts.element, `${kind} hits`);
      for (const row of c.hits.rows.filter((x) => x.each)) {
        near(row.times * row.listed * row.part, row.value, `${kind} ${row.name ?? 'skill'} on the weakest part`);
        assert.ok(row.part >= Math.min(...zones) - 1e-9 && row.part <= Math.max(...zones) + 1e-9, `${kind} ${row.name}: part ${row.part}`);
      }
      near(c.shells?.total ?? 0, e.parts.shells, `${kind} shells`);
      near(c.sum.total, e.damage, `${kind} damage`);
      for (const row of c.sum.rows.filter((x) => x.affinity)) {
        assert.ok(Math.abs(row.value / (c.sum.rows[0].value * row.affinity * row.extra) - 1) < 0.006, `${kind}: the sum shown for critical hits is wrong`);
        seen.formulas += 1;
      }
      const steps = [c.attack, c.element, c.affinity, c.critical, c.hits, c.shells, c.sum].filter(Boolean);
      for (const s of steps) for (const row of s.rows) if (row.name) (s === c.sum ? seen.inSum : seen.names).add(row.name); else seen.shown.add(row.skill);
      for (const x of c.indirect) { seen.reasons.add(x.why); seen.shown.add(x.skill); }
      for (const x of e.used.terms) seen.sums.add(x.sum);
    }
  }
  assert.ok(seen.formulas > 100);
  assert.deepEqual(SUMS.filter((s) => !seen.sums.has(s)), []);
});

test('no skill that raises the damage is missing from the calculation', () => {
  const inTheTotal = new Set(['guardMv', 'parryMv', 'stunMv', 'stunUp', 'bubble', 'hellfire', 'bleeding', 'blood', 'hp']);
  for (const [kind, w] of kinds) {
    const context = buildContext(db, effects, { type: w.type, ele: w.ele, ailment: w.ele, ailments: ['poison', 'paralysis'], group: true, monster: null, armorGrade: 10, events: true, hp: 'any' });
    const values = weaponValues(db, w, 10, 5, 20)[0], helpers = new Map(context.used.filter((id) => context.need.some((i) => context.used[i] === id)).map((id) => [id, 5]));
    for (const rotation of rotations(db, w, 0).slice(-1)) for (const stance of context.stances) {
      const plain = evaluate(db, context, values, rotation, stance, helpers);
      for (const id of context.used) {
        const more = evaluate(db, context, values, rotation, stance, new Map([...helpers, [id, 5]]));
        if (Math.abs(more.damage / plain.damage - 1) < 1e-9 || more.used.terms.filter((x) => x.skill === id).every((x) => inTheTotal.has(x.sum))) continue;
        const c = calculation(values, rotation, more), shown = [...[c.sum, c.attack, c.element, c.affinity, c.critical, c.hits, c.shells].filter(Boolean).flatMap((s) => s.rows), ...c.indirect];
        assert.ok(shown.some((x) => x.skill === id), `${kind}: ${db.skills[id].name} changes the damage and is not shown`);
      }
    }
  }
});

test('critical skills are shown when affinity is negative on average but positive for part of the hunt', () => {
  const w = { ...kinds.values().next().value, skills: [] }, context = buildContext(db, effects, { type: w.type, ele: w.ele, ailment: w.ele, ailments: [], monster: null, armorGrade: 10, events: true, hp: 'any' });
  const id = (name) => db.skills.findIndex((s) => s.name === name), boost = id('Critical Boost');
  const values = { ...weaponValues(db, w, 10, 5, 20)[0], crit: -40 }, rotation = rotations(db, w, 0)[0];
  const e = evaluate(db, context, values, rotation, context.stances[0], new Map([[id('Weakness Exploit'), 1], [id('Latent Power'), 2], [boost, 5]])), c = calculation(values, rotation, e);
  assert.ok(e.affinity < 0 && e.parts.critical > 0);
  assert.ok(c.critical.rows.some((row) => row.skill === boost));
  near(c.sum.total, e.damage, 'damage');
});

test('a special shows the motion values of its moves and the weakest part apart', () => {
  const w = db.weapons.find((x) => x.type === 'lance' && x.atk[49] > 0), context = buildContext(db, effects, { type: 'lance', ele: w.ele, ailment: w.ele, ailments: [], monster: null, armorGrade: 10, events: true, hp: 'any' });
  const zones = [1.4, 1.45, 1.4, 1.3], rotation = rotations(db, w, 0, { zones })[0], values = weaponValues(db, w, 10, 5, 20)[0];
  const special = calculation(values, rotation, evaluate(db, context, values, rotation, context.stances[0], new Map())).hits.rows.find((row) => row.name === 'special');
  near(special.listed, Math.max(...db.combos.lance.sp.filter((c) => !c.style).map((c) => c.mv)), 'motion values');
  near(special.part, 1.4, 'weakest part');
});

test('every line of the calculation has words in both languages', () => {
  for (const [lang, t] of Object.entries(TEXT)) {
    for (const name of seen.names) assert.ok(t.calculation.rows[name], `${lang} ${name}`);
    for (const name of seen.inSum) assert.ok(t.from[name] ?? t.calculation.rows[name], `${lang} ${name} in the damage`);
    for (const why of seen.reasons) assert.ok(t.calculation.indirect[why], `${lang} ${why}`);
  }
});
