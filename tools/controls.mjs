import { buildContext, evaluate, playable, rotations, zonesOf } from '../assets/build-model.js';

const SIGN = { fire: '火', water: '水', thunder: '雷', ice: '冰', dragon: '龍' };
const ATTACK = '屬性攻擊';

export const siteKey = (key) => key.replace(/^[火水雷冰龍]屬性攻擊強化$/, ATTACK);
export const ourKey = (key, ele) => (key === ATTACK ? `${SIGN[ele]}${ATTACK}強化` : key);

export function customized(db, weapon, sc, choice, grade = 10, level = 5) {
  const i = (grade - 1) * 5 + level - 1, values = { atk: weapon.atk[i], ele: weapon.eleVal?.[i] ?? 0, crit: weapon.aff?.[i] ?? 0 };
  const rows = Array.from({ length: sc }, (_, l) => l + 1).filter((l) => l !== 5 && db.sc[weapon.sc][l])
    .map((l) => (l % 5 ? db.sc[weapon.sc][l] : db.sc[weapon.sc][l].find(([k]) => k === choice[l / 5 - 2])));
  for (const [k, n] of rows) values[k] += n;
  return values;
}

export const gapsOf = (db, effects, book, row) => book.monsters.map((key, i) => ({ key: key ?? 'no monster', gap: perHundred(db, effects, row, key && { key, ...book.weak[key] }) / row.totals[i] - 1 }));

export function perHundred(db, effects, { type, weapon: set, style = 0, values, levels }, monster) {
  const weapon = db.weapons.find((w) => w.type === type && w.set === set);
  const context = buildContext(db, effects, { type, ele: weapon.ele, ailment: weapon.ele, ailments: ['poison', 'paralysis'], group: false, monster, armorGrade: 10, events: true, hp: 'any', zone: 1 });
  const ids = new Map(Object.entries(levels).map(([k, n]) => [db.skills.findIndex((s) => s.key === k), n]));
  const all = rotations(db, weapon, style, { zones: zonesOf(db, context.ctx) }).map((r) => ({ ...r, boost: 0 })).flatMap((r) => context.stances.filter((s) => playable(r, s)).map((s) => evaluate(db, context, { shell: 0, spShell: 0, ...values }, r, s, ids)));
  const best = all.filter((e) => e.mv > 0).reduce((a, b) => (b.damage > a.damage ? b : a));
  return (best.damage - best.parts.reflection - best.parts.shells) / best.mv * 100;
}
