import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  PACE, PARTS, TYPE_PACE, SITUATIONAL, buildContext, comboSeconds, evaluate, gunStep, levelsAt, packContext, partTimeSkills, packWeapon, playable, rotations, skillsLeftOut, softSpots, stylesOf, unpack, weaponValues,
} from '../assets/build-model.js';
import { TEXT } from '../assets/build-text.js';
import { narrow } from '../assets/combobox.js';
import { loadEngine, createFinder } from '../assets/build-engine.js';

const read = (path) => readFile(new URL(`../${path}`, import.meta.url));
const db = JSON.parse(await read('data/mhn.json')), effects = JSON.parse(await read('data/effects.json'));
const engine = await loadEngine(await read('assets/engine.wasm'));
const OPTIONS = { grade: 10, level: 5, sc: 20, armorGrade: 10, events: false, hp: 'any' };

let seed = 1;
const random = (n) => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return Math.floor(seed / 2 ** 32 * n); };
const pick = (list) => list[random(list.length)];
const sample = (list, n) => { const rest = [...list], out = []; while (rest.length && out.length < n) out.push(rest.splice(random(rest.length), 1)[0]); return out; };
const PLAIN = { zones: [1, 1, 1, 1] };
const near = (a, b, what) => assert.ok(Math.abs(a / b - 1) < 1e-9, `${what}: ${a} is not ${b}`);

const contextOf = (weapon, more = {}) => buildContext(db, effects, {
  type: weapon.type, ele: weapon.ele, ailment: weapon.ele, ailments: [], group: false, monster: null, armorGrade: 10, events: true, hp: 'any', ...more,
});
const skill = (name) => db.skills.findIndex((s) => s.name === name);

const kinds = new Map();
db.weapons.forEach((w, i) => { if (w.atk[49] > 0) for (const k of [`${w.type} ${w.ele}`, w.partial && `${w.type} partial`]) if (k && !kinds.has(k)) kinds.set(k, i); });
const weapons = [...new Set(kinds.values())];

test('the engine and the plain formula agree on random sets', () => {
  const seen = { negative: 0, fierce: 0, capped: 0, noElement: 0, partial: 0, avidity: 0, weakness: 0 };
  let sets = 0;
  const unpublished = db.weapons.filter((w) => w.set === 'daim').map((w) => ({ ...w, eleVal: Array(50).fill(0), partial: true }));
  for (const w of [...weapons.map((i) => db.weapons[i]), ...unpublished]) {
    const monster = random(3) ? null : pick(db.monsters);
    const context = contextOf(w, { monster, group: !random(2), ailments: random(2) ? ['poison'] : [], specialSeconds: 3 + random(5),
      uptime: Object.fromEntries(sample(Object.keys(effects.skills), random(3) * 20).map((k) => [k, random(21) * 5])) });
    engine.context(packContext(db, context));
    const style = pick(stylesOf(db, w, 20)), rots = rotations(db, w, style, { counters: random(8) });
    if (!rots.length) continue;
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
  let traps = 0, wished = 0;
  for (let n = 0; n < 16; n++) {
    const w = db.weapons[pick(weapons)], context = contextOf(w, { keepAll: true, hp: pick(['full', 'hit', 'low']) });
    context.parts = context.parts.map((list) => sample(list, 3));
    context.stones = new Map(sample([...context.stones], 3));
    const want = context.ctx.want = new Map(n % 2 ? sample([...context.stones.keys(), ...new Set(context.parts.flat().flatMap((q) => q.skills.map(([id]) => id)))], 1 + random(2)).map((id) => [id, 1 + random(Math.min(4, db.skills[id].max))]) : []);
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
        if (a > 5 || b > 5 || c > 5) continue;
        const all = new Map(levels);
        [a, b, c].forEach((l, i) => { if (l && ids[i] !== undefined) all.set(ids[i], (all.get(ids[i]) ?? 0) + l); });
        for (const stance of context.stances) {
          if (stance.play === 'evade' && all.get(reckless)) continue;
          if ([...want].some(([id, l]) => (all.get(id) ?? 0) < l)) continue;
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
      if (!best) { assert.equal(r, null, 'nothing has the skills asked for'); continue; }
      wished += want.size > 0;
      near(r[0], best, `${w.type} ${w.ele} case ${n} effort ${effort}`);
      const set = unpack(db, context, values, rots, r, own);
      near(evaluate(db, context, set.values, set.rotation, set.stance, set.levels).damage, best, 'the set that is returned');
    }
    traps += best > plainBest * 1.05;
  }
  assert.ok(wished > 3, `only ${wished} cases with skills asked for`);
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
      assert.ok(r.main.rate + r.main.shells[0] > 0 && r.main.rate + r.main.shells[0] < 150 && r.special.mv + (r.special.shells ?? 0) > 0, `${w.set} ${w.type}: ${r.main.name}`);
      if (/^(Backstep|Evade)/.test(r.main.name)) assert.ok(!playable(r, { play: 'stand' }), `${r.main.name} dodges`);
    }
  }
});

test('one more blight never lowers the uptime of Resuscitate or Coalescence', () => {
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

const fullLevels = (r) => {
  const all = new Map();
  for (const [s, l] of [...r.weaponLevels, ...r.pieces.flatMap((p) => [...levelsAt(p.piece.skills, 10), ...p.stones.map((id) => [id, 1])])]) all.set(s, (all.get(s) ?? 0) + l);
  return all;
};
const keyOf = (name) => db.skills[skill(name)].key;

test('skills that must be on the set are on it, at the lowest price', () => {
  const finder = createFinder(db, effects, engine), wishes = [{ 'Lock On': 1 }, { Provoker: 1 }, { 'Guard Up': 1, 'Lock On': 1 }, { 'Piercing Gaze': 1, 'Lock On': 1 }, { 'Tail Partbreaker': 1, Partbreaker: 5 }, { Earplugs: 3, 'Artful Dodger': 2 }];
  for (const wish of wishes) for (const index of sample(weapons, 2)) {
    const want = Object.fromEntries(Object.entries(wish).map(([name, l]) => [keyOf(name), l]));
    const [free] = finder.find(index, { ...OPTIONS, style: 0 }, 1), [set] = finder.find(index, { ...OPTIONS, style: 0, want }, 1), [quick] = finder.find(index, { ...OPTIONS, style: 0, want }, 0);
    for (const r of [set, quick]) for (const [name, l] of Object.entries(wish)) assert.ok(fullLevels(r).get(skill(name)) >= l, `${name} is missing`);
    assert.ok(set.damage <= free.damage * (1 + 1e-9) && quick.damage > set.damage * 0.97);
    near(evaluate(db, set.context, set.values, set.rotation, set.stance, set.levels).damage, set.damage, 'the wish does not change the damage');
  }
  assert.equal(finder.find(weapons[0], { ...OPTIONS, want: { [keyOf('Tail Partbreaker')]: 1, [keyOf('Piercing Gaze')]: 1 } }, 1).length, 0);
});

test('the breakdown adds up to the damage', () => {
  const finder = createFinder(db, effects, engine), sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  for (const index of sample(weapons, 6)) for (const r of finder.find(index, OPTIONS, 0)) {
    const e = evaluate(db, r.context, r.values, r.rotation, r.stance, r.levels);
    near(sum(e.parts), r.damage, 'parts');
    near(sum(e.moves), r.damage, 'moves');
    const levels = new Map([[skill('Critical Ferocity'), 5]]), low = { ...r.values, crit: -50 };
    const [plain, fierce] = [new Map(), levels].map((l) => evaluate(db, r.context, low, r.rotation, r.stance, l).parts);
    assert.ok(plain.negative < 0 && plain.ferocity === 0 && fierce.negative < 0 && fierce.ferocity > 0 && r.context.local.size);
  }
});

test('gunlance shells do fixed damage by weapon grade, whatever the attack, element and affinity', () => {
  const w = db.weapons.find((x) => x.type === 'gunlance' && x.set === 'devi'), context = contextOf(w, { hp: 'full' }), stance = context.stances.find((s) => s.play === 'reckless');
  const rot = rotations(db, w, 0).find((r) => r.main.name.startsWith('Charged Shelling') && !r.counter), values = weaponValues(db, w, 10, 5, 0)[0];
  const run = (v, skills = {}) => evaluate(db, context, { ...values, ...v }, rot, stance, new Map(Object.entries(skills).map(([name, l]) => [skill(name), l])));
  const plain = run({});
  near(plain.parts.shells, plain.damage, 'nothing but shells');
  near(run({ atk: 5000, ele: 0, crit: 90 }, { 'Attack Boost': 5, 'Dragon Attack': 5 }).damage, plain.damage, 'attack, element and affinity');
  near(run({}, { Artillery: 5 }).damage, plain.damage * 1.4, 'Artillery');
  const shot = (mv, more = 1) => Math.ceil(mv / 100 * values.shell * 1.65 * more);
  assert.deepEqual([shot(66), shot(158), shot(155, values.spShell / values.shell)], [1739, 4161, 4490], 'numbers read from a video of this weapon');
  assert.ok(weaponValues(db, w, 5, 5, 0)[0].shell < values.shell / 3);
  assert.equal(weaponValues(db, db.weapons.find((x) => x.type === 'lance'), 10, 5, 0)[0].shell, 0);
});

test('gunlance loops: buffs raise damage and not time, one cannon per Erupting Cannon, and the best chain is as strong as that of other weapons', () => {
  const g = db.combos.gunlance, loops = g.combos.filter((c) => !c.counter), worth = (c) => c.mv - c.art * (1 - g.worth);
  const strongest = Math.max(...loops.filter((c) => !c.style).map((c) => worth(c) / comboSeconds(db, 'gunlance', c)));
  near(strongest, PACE.mvPerSecond * TYPE_PACE.gunlance[0], 'pace');
  for (const c of g.combos) {
    const cannons = c.steps.filter((s) => s.startsWith('erupting-cannon'));
    assert.ok(cannons.length <= 1 && (!cannons.length || cannons[0].endsWith('enhanced') === c.counter), c.names.join());
    assert.equal(!!c.shellBoost, c.style === 1 && c.steps.includes('ground-splitter'));
    assert.equal(!!c.thrustBoost, cannons.length === 1);
    assert.ok(!c.extraShells || c.style === 2 && comboSeconds(db, 'gunlance', c) * TYPE_PACE.gunlance[2] <= 15, 'the buff lasts the whole loop');
    assert.ok(!c.shellBoost || comboSeconds(db, 'gunlance', c) * TYPE_PACE.gunlance[1] <= 25, 'the buff lasts the whole loop');
    const { shellBoost, thrustBoost, extraShells, ...plain } = c;
    assert.equal(comboSeconds(db, 'gunlance', plain), comboSeconds(db, 'gunlance', c));
  }
  const w = db.weapons.find((x) => x.type === 'gunlance' && x.v === 'wide'), loop = rotations(db, w, 2, { counters: 0, ...PLAIN }).find((r) => r.main.name.startsWith('Rising Slash → Fire Thrust')).main;
  const c = loops.find((x) => x.style === 2 && x.v === 'wide' && x.steps.length === 4 && x.steps[0] === 'rising-slash'), t = comboSeconds(db, 'gunlance', c);
  near(loop.rate, (37 + 32) * 1.2 / t, 'thrusts');
  near(loop.shells[0], (160 + 2 * 82) / t, 'shells');
});

test('a skill counts for the share of the hunt it is active', () => {
  const w = db.weapons.find((x) => x.type === 'lance' && !x.ele && x.atk[49] > 0), monster = (key) => db.monsters.find((m) => m.key === key);
  const rot = rotations(db, w, 0)[0], values = weaponValues(db, w, 10, 5, 20)[0];
  const with_ = (name, level, more, play = 'reckless') => {
    const context = contextOf(w, { hp: 'full', ...more }), stance = context.stances.find((s) => s.play === play);
    return evaluate(db, context, values, rot, stance, new Map([[skill(name), level]]));
  };
  const quiet = db.monsters.find((m) => !m.roar && !m.elder).key, loud = db.monsters.find((m) => m.roar && !m.elder).key, elder = db.monsters.find((m) => m.roar && m.elder).key;
  const valor = (more) => Math.round(with_('Valor', 5, more).attack - values.atk);
  assert.equal(valor({ monster: monster(loud) }), 500, 'the preset');
  assert.equal(valor({ monster: monster(elder) }), 750, 'the preset for elder dragons');
  assert.equal(valor({ monster: monster(loud), uptime: { [keyOf('Valor')]: 70 } }), 700, 'the value of the hunter');
  assert.equal(valor({ monster: monster(quiet), uptime: { [keyOf('Valor')]: 70 } }), 0, 'a monster that does not roar');
  const reflect = (n) => with_('Reflection', 5, { monster: monster(loud), uptime: { [keyOf('Reflection')]: n } }).parts.reflection;
  assert.ok(reflect(0) === 0 && reflect(50) > 0);
  near(reflect(100), 2 * reflect(50), 'Reflection grows with the attacks that are guarded');
  const list = (m, health) => new Map(partTimeSkills(db, effects, w, m && monster(m), health).map((s) => [db.skills.find((x) => x.key === s.key).name, s]));
  assert.equal(list(quiet, 'full').get('Valor').never, 'roar');
  assert.equal(list(loud, 'full').get('Heroics').never, 'health');
  assert.equal(list(loud, 'low').get('Heroics').never, null);
  assert.equal(list(null, 'full').get('Reflection').preset, 50);
  assert.ok(!list(null, 'full').has('Attack Boost'), 'always active');
  for (const index of weapons) {
    const x = db.weapons[index], r = stylesOf(db, x, 20).flatMap((n) => rotations(db, x, n));
    for (const { key, never } of partTimeSkills(db, effects, x, null, 'full')) {
      if (never) continue;
      const id = db.skills.findIndex((s) => s.key === key), levels = new Map([[id, 5], [skill('Hellfire Cloak'), 3]]);
      const each = (n) => { const c = contextOf(x, { hp: 'full', uptime: { [key]: n } }); return r.map((q) => Math.max(...c.stances.map((s) => evaluate(db, c, { atk: 1000, ele: x.ele ? 500 : 0, crit: 10, shell: x.type === 'gunlance' ? 500 : 0, spShell: x.type === 'gunlance' ? 550 : 0 }, q, s, levels).damage))); }, off = each(0);
      assert.ok(each(100).some((damage, i) => damage > off[i]), `${db.skills[id].name} on ${x.type} ${x.ele}`);
    }
  }
});

test('Reckless rules out perfect evades even when its damage is switched off', () => {
  const finder = createFinder(db, effects, engine), index = db.weapons.findIndex((w) => w.set === 'ore' && w.type === 'shield-sword');
  const only = db.armor.greaves.find((p) => p.skills.some((k) => k.s === skill('Reckless')));
  const exclude = db.armor.greaves.filter((p) => p !== only).map((p) => `greaves:${p.set}`);
  for (const r of finder.find(index, { ...OPTIONS, exclude, uptime: { [keyOf('Reckless')]: 0 } }, 1)) {
    assert.ok(fullLevels(r).get(skill('Reckless')) > 0);
    assert.notEqual(r.stance.play, 'evade');
  }
});

test('the list of builds: different armor, best first, starting with the best set', () => {
  const finder = createFinder(db, effects, engine), worn = (r) => r.pieces.map((p) => p.piece.set).join();
  for (const index of sample(weapons, 4)) for (const want of [{}, { [keyOf('Lock On')]: 1, [keyOf('Partbreaker')]: 2 }]) {
    const o = { ...OPTIONS, style: 0, want }, [best] = finder.find(index, o, 1), list = finder.builds(index, o, 20);
    assert.equal(list.length, 20);
    assert.equal(new Set(list.map(worn)).size, 20, 'no armor twice');
    assert.ok(list[0].damage >= best.damage * (1 - 1e-9));
    list.forEach((r, i) => {
      assert.ok(!i || r.damage <= list[i - 1].damage, 'best first');
      for (const [key, l] of Object.entries(want)) assert.ok(fullLevels(r).get(db.skills.findIndex((s) => s.key === key)) >= l);
      near(evaluate(db, r.context, r.values, r.rotation, r.stance, r.levels).damage, r.damage, 'damage');
    });
    const r = list[1 + random(19)], exclude = PARTS.flatMap((part, i) => db.armor[part].filter((p) => p.set !== r.pieces[i].piece.set).map((p) => `${part}:${p.set}`));
    assert.ok(r.damage > finder.find(index, { ...o, exclude }, 1)[0].damage * 0.995, 'its stones');
  }
  const few = PARTS.flatMap((part) => db.armor[part].slice(part === 'helm' ? 2 : 1).map((p) => `${part}:${p.set}`));
  const short = finder.builds(weapons[0], { ...OPTIONS, style: 0, exclude: few }, 20);
  assert.ok(short.length >= 1 && short.length <= 2);
});

test('typing narrows down a list', () => {
  const items = [{ value: 1, text: 'Lock On', group: 'a' }, { value: 2, text: 'Partbreaker' }, { value: 3, text: 'Special Partbreaker' }, { value: 4, text: '弱点特効', also: 'Weakness Exploit' }];
  const found = (typed) => narrow(items, typed).map((x) => x.value);
  assert.deepEqual(found(''), [1, 2, 3, 4]);
  assert.deepEqual(found('part'), [2, 3]);
  assert.deepEqual(found('PART spec'), [3]);
  assert.deepEqual(found('exploit'), [4], 'also by the English name');
  assert.deepEqual(found('zzz'), []);
});

test('a typed number finds that number before longer ones', () => {
  const first = (texts, typed) => narrow(texts.map((text) => ({ value: text, text })), typed)[0]?.value;
  assert.equal(first(['10', '9', '1'], '1'), '1');
  assert.equal(first(['95%', '50%', '5%'], '5'), '5%');
  assert.equal(first(['Level 15', 'Level 5', 'None'], '5'), 'Level 5');
  assert.equal(first(['レベル15', 'レベル5'], '5'), 'レベル5');
  assert.equal(narrow([{ value: 100, text: '100%', also: '100' }, { value: 0, text: 'Off', also: '0' }], '0')[0].value, 0);
  assert.equal(first(['Azure Rathalos', 'Rathalos'], 'rathalos'), 'Rathalos');
});

test('results fit the contract, whatever is excluded', () => {
  const finder = createFinder(db, effects, engine);
  for (const index of sample(weapons, 6)) {
    const [best] = finder.find(index, { ...OPTIONS, style: 0 }, 1);
    assert.equal(best.gap, null);
    assert.equal(best.pieces.length, 5);
    assert.ok(best.runs >= best.hits && best.pieces.every((p) => p.stones.length <= p.slots));
    near(evaluate(db, best.context, best.values, best.rotation, best.stance, best.levels).damage, best.damage, 'damage');
    const p = pick(best.pieces);
    const [less] = finder.find(index, { ...OPTIONS, style: 0, exclude: [`${p.part}:${p.piece.set}`] }, 1);
    assert.ok(less.damage <= best.damage * (1 + 1e-9), `${db.weapons[index].name} gets better without ${p.piece.set}`);
    const out = pick([...best.levels.keys()].filter((id) => !best.weaponLevels.some(([s]) => s === id)));
    const [bare] = finder.find(index, { ...OPTIONS, style: 0, skillsOut: [db.skills[out].key] }, 1);
    assert.ok(bare.damage <= best.damage * (1 + 1e-9) && !fullLevels(bare).has(out), `${db.skills[out].name} is still there`);
  }
  assert.equal(PARTS.length, 5);
});

test('without driftstones no piece has one, and situational skills are not counted until they are allowed', () => {
  const finder = createFinder(db, effects, engine), base = { ...OPTIONS, hp: 'full' };
  const index = weapons.find((i) => db.weapons[i].ele === 'fire'), best = (o) => Math.max(...finder.find(index, { ...base, ...o }, 1).map((r) => r.damage));
  const bare = finder.find(index, { ...base, driftstones: false }, 1);
  assert.ok(bare.length && bare.every((r) => r.pieces.every((p) => !p.stones.length)));
  assert.ok(Math.max(...bare.map((r) => r.damage)) < best({}));
  const ignored = new Set(SITUATIONAL);
  for (const key of SITUATIONAL) assert.ok(db.skills.some((s) => s.key === key) && effects.skills[key], key);
  for (const r of finder.find(index, { ...base, ignore: SITUATIONAL }, 1)) assert.ok(![...r.levels.keys()].some((s) => r.context.local.has(s) && ignored.has(db.skills[s].key)));
  assert.ok(best({ ignore: SITUATIONAL }) <= best({}));
});

test('a bowgun fires every ammo type in turn, because a reload loads the next one', () => {
  const gun = db.weapons.find((w) => w.type === 'light-gun' && w.set === 'baze'), all = rotations(db, gun, 0, PLAIN);
  assert.equal(all.length, 1);
  const shots = db.combos['light-gun'].ammo, { recoil, reload } = db.frames;
  const mv = gun.ammo.reduce((sum, a) => sum + a.n * shots[a.cat].mv, 0);
  const at = (rec, rel) => gun.ammo.reduce((sum, a) => sum + reload[gunStep(a.rel, rel, 'reload', gun.type, a)] + a.n * recoil[gunStep(a.rec, rec, 'recoil', gun.type, a)], 0) / 60 / PACE.gunFiring / TYPE_PACE[gun.type][0];
  near(all[0].main.rate, mv / at(0, 0), 'motion values per second');
  near(all[0].gun[3 * 4 + 3], at(0, 0) / at(3, 3), 'speed with both skills at level 3');
  assert.equal(all[0].main.name, gun.ammo.map((a) => a.name).join(' → '));
});

test('skills for certain weapons and moves count there and nowhere else', () => {
  const grows = (name, weapon, level = 3) => {
    const context = contextOf(weapon, { hp: 'full' }), id = skill(name);
    const values = { atk: 2000, ele: 500, crit: 10, shell: weapon.type === 'gunlance' ? 500 : 0, spShell: weapon.type === 'gunlance' ? 550 : 0 };
    const gains = stylesOf(db, weapon, 20).flatMap((style) => rotations(db, weapon, style)).flatMap((r) => context.stances.filter((s) => playable(r, s)).map((s) => evaluate(db, context, values, r, s, new Map([[id, level]])).damage / evaluate(db, context, values, r, s, new Map()).damage - 1));
    assert.ok(Math.min(...gains) > -1e-9, `${name} lowers the damage on ${weapon.type}`);
    return Math.max(...gains) > 1e-9;
  };
  const on = (name, ele, level) => db.types.map((t) => t.key).filter((type) => weapons.some((i) => db.weapons[i].type === type && (!ele || db.weapons[i].ele === ele) && grows(name, db.weapons[i], level))).sort();
  assert.deepEqual(on('Heavy Shield'), ['gunlance', 'lance', 'shield-sword']);
  assert.deepEqual(on('Final Shot'), ['charge-blade', 'gunlance', 'heavy-gun', 'light-gun']);
  assert.deepEqual(on('Morph Attack Boost'), ['charge-blade', 'switch-axe']);
  assert.deepEqual(on('Aggressive Dodger'), db.types.map((t) => t.key).sort());
  assert.ok(!on('Stunning Impact').some((type) => ['dual-blades', 'long-sword', 'bow'].includes(type)));
  for (const type of ['long-sword', 'hammer', 'switch-axe']) assert.ok(on('Retaliation').includes(type), `Retaliation on ${type}`);
  for (const [name, ele] of [['Blast Exploit', 'blast'], ['Rude Awakener', 'sleep'], ['Paralytic Surge', 'paralysis']]) {
    assert.ok(on(name, ele).includes('great-sword'), `${name} on a ${ele} weapon`);
    assert.deepEqual(on(name, 'fire'), [], `${name} without ${ele}`);
  }
});

test('a perfect evade makes the first hit of the next attack stronger, and only that hit', () => {
  const w = db.weapons.find((x) => x.type === 'great-sword' && !x.ele && x.atk[49] > 0), context = contextOf(w, { hp: 'full' });
  const stance = context.stances.find((s) => s.play === 'evade'), values = { atk: 1000, ele: 0, crit: 0, shell: 0, spShell: 0 }, id = skill('Aggressive Dodger');
  const r = rotations(db, w, 0).find((x) => x.counter && x.dodges > 1 && x.counter.opener[0] > x.special.opener[0]);
  const gain = (stanceOf, level) => evaluate(db, context, values, r, stanceOf, new Map([[id, level]])).damage - evaluate(db, context, values, r, stanceOf, new Map()).damage;
  near(gain(stance, 5), 0.6 * r.dodges * r.counter.opener[0] * 1000 / 100, 'the openers at 60%');
  for (const s of context.stances.filter((x) => x.play !== 'evade')) assert.equal(gain(s, 5), 0);
});

test('every reason for leaving a skill out is for a skill that exists and is not counted', () => {
  for (const [reason, keys] of Object.entries(effects.notCounted)) for (const key of keys) {
    assert.ok(db.skills.some((s) => s.key === key), key);
    assert.ok(!effects.skills[key], `${key} is counted`);
    assert.ok(reason === 'defence' || (TEXT.en.why[reason] && TEXT.ja.why[reason]), reason);
  }
  const groups = skillsLeftOut(db, effects);
  assert.ok(groups.some((g) => g.reason === 'air' && g.names.some((n) => (n.en ?? n) === 'Jump Master')));
  assert.ok(!groups.some((g) => g.reason === 'defence'));
  const added = { ...db, skills: [...db.skills, { key: 'new', name: 'Brand New', max: 1, desc: ['Damage +10%'] }] };
  assert.deepEqual(skillsLeftOut(added, effects).find((g) => g.reason === 'unknown').names, ['Brand New']);
});

test('the moves page has the moves and a time for every combo of every weapon type', () => {
  for (const t of db.types) {
    const { moves, combos } = db.combos[t.key];
    assert.ok(moves.length > 10 && moves.every((m) => m.name && m.style <= t.styles.length && m.hits.some(([mv]) => mv > 0)), t.key);
    for (const c of combos) assert.ok(comboSeconds(db, t.key, c) > 0, `${t.key} ${c.names}`);
  }
  const named = new Set(db.combos['great-sword'].moves.map((m) => m.name));
  for (const c of db.combos['great-sword'].combos) for (const n of c.names) assert.ok(named.has(n) || /Evade|Attack|Guard/.test(n), n);
});

test('Heavy Shield changes how a Shield Tackle lance is played', () => {
  const w = db.weapons.find((x) => x.type === 'lance' && !x.ele && x.sc && x.atk[49] > 0), context = contextOf(w, { hp: 'full' });
  const values = { atk: 2500, ele: 0, crit: 0, shell: 0, spShell: 0 }, stance = context.stances.find((s) => s.play === 'reckless');
  const best = (level) => rotations(db, w, 1).map((r) => ({ name: r.main.name, damage: evaluate(db, context, values, r, stance, new Map(level ? [[skill('Heavy Shield'), level]] : [])).damage })).reduce((a, b) => (b.damage > a.damage ? b : a));
  assert.equal(best(0).name, 'Charged Wide Sweep → Shield Tackle');
  assert.equal(best(5).name, 'Shield Tackle → Shield Charge → Shield Attack');
});

test('guarding strengthens the spear of a Shield Tackle lance, not its shield', () => {
  const w = db.weapons.find((x) => x.type === 'lance' && !x.ele && x.sc && x.atk[49] > 0), boost = (counters) => rotations(db, w, 1, { counters })[0].boost;
  assert.equal(boost(0), 0);
  near(boost(5), 0.3 * 62.5 / 75, 'five guards, spread over the hunt');
  assert.ok(boost(12) < 0.3 && boost(12) > boost(5));
  assert.ok(rotations(db, w, 0).every((r) => !r.boost));
});

test('Heavy Shield does not strengthen Reflection, and a teammate can paralyse for a bowgun', () => {
  const at = (type, more, name, level) => {
    const w = db.weapons.find((x) => x.type === type && !x.ele && x.atk[49] > 0) ?? db.weapons.find((x) => x.type === type && x.atk[49] > 0);
    const context = contextOf(w, { hp: 'full', ...more }), id = skill(name), other = skill('Reflection');
    return evaluate(db, context, { atk: 1000, ele: 0, crit: 0, shell: 0, spShell: 0 }, rotations(db, w, 0)[0], context.stances.find((s) => s.play === 'reckless'), new Map([[other, 5], ...(level ? [[id, level]] : [])]));
  };
  const plain = at('shield-sword', {}, 'Heavy Shield', 0), shield = at('shield-sword', {}, 'Heavy Shield', 5);
  near(shield.parts.reflection, plain.parts.reflection, 'Reflection');
  for (const type of ['light-gun', 'heavy-gun']) {
    assert.ok(at(type, { ailments: ['paralysis'] }, 'Paralytic Surge', 3).attack > at(type, { ailments: ['paralysis'] }, 'Paralytic Surge', 0).attack, type);
    assert.equal(at(type, {}, 'Paralytic Surge', 3).attack, at(type, {}, 'Paralytic Surge', 0).attack);
  }
});

test('every weapon type and style has its own speed from real hunts, and damage follows it', () => {
  assert.deepEqual(Object.keys(TYPE_PACE).sort(), db.types.map((t) => t.key).sort());
  for (const t of db.types) {
    const pace = TYPE_PACE[t.key];
    assert.equal(pace.length, t.styles.length + 1, t.key);
    assert.ok(pace.every((x) => x > 0.5 && x < 1.5), t.key);
    const w = db.weapons.find((x) => x.type === t.key && x.sc && x.sc !== 'unknown');
    assert.deepEqual(stylesOf(db, w, 20), [0, 1, 2]);
    assert.deepEqual(stylesOf(db, w, 4), [0]);
    if (db.combos[t.key].styles.length) continue;
    const rate = (style) => Math.max(...rotations(db, w, style, { counters: 0 }).map((r) => r.main.rate));
    for (const style of [1, 2]) near(rate(style) / rate(0), pace[style] / pace[0], t.key);
  }
});

test('every hit lands on the weakest part, except damage that ignores the part', () => {
  const zones = [1.4, 1.45, 1.5, 1.3], find = (type, v) => db.weapons.find((w) => w.type === type && w.atk[49] > 0 && (!v || w.v === v));
  const main = (w, name, more, style = 0) => rotations(db, w, style, { counters: 0, zones: more }).find((r) => r.main.name.includes(name)).main;
  const raised = (w, name, style) => main(w, name, zones, style).rate / main(w, name, PLAIN.zones, style).rate;
  near(raised(find('great-sword'), 'Slash'), 1.4, 'a cut');
  near(raised(find('hammer'), ''), 1.45, 'a blunt hit');
  near(raised(find('bow'), ''), 1.5, 'an arrow');
  const gunlance = find('gunlance'), shells = (more) => main(gunlance, 'Shelling', more).shells[0];
  near(shells(zones), shells(PLAIN.zones), 'a shell');
  const mixed = [find('charge-blade', 'impact'), find('switch-axe')].map((w) => rotations(db, w, 0, { counters: 0, zones: [2, 2, 2, 1] }).map((r, i) => r.main.rate / rotations(db, w, 0, { counters: 0, ...PLAIN }).find((x) => x.main.name === r.main.name)?.main.rate));
  for (const list of mixed) assert.ok(list.some((x) => x > 1 && x < 2 - 1e-9), 'explosions of phials ignore the part');
  const bullet = db.combos['heavy-gun'].ammo;
  assert.deepEqual(['sticky', 'cluster', 'wyvern', 'slicing', 'normal'].map((k) => bullet[k].kinds.mv), [[0, 0, 1, 69], [0, 0, 1, 177], [0, 0, 0, 136], [78, 0, 1, 0], [0, 0, 26, 0]]);
  for (const type of Object.values(db.combos)) for (const c of [...type.combos, ...type.sp]) assert.ok(Math.abs(c.kinds.mv.reduce((a, b) => a + b, 0) - c.mv) < 0.3, c.steps.join());
  const basarios = db.monsters.find((m) => m.name === 'Basarios');
  assert.deepEqual(softSpots(db, basarios), [...basarios.soft.map((x) => x / 100), 1.3]);
  assert.deepEqual(softSpots(db, null), [1.4, 1.45, 1.4, 1.3]);
  for (const m of db.monsters.filter((x) => x.parts.length)) assert.ok(m.soft.every((x) => x >= 100 && x <= 180), m.name);
});
