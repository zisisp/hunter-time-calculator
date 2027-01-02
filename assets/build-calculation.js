const KIND_OF = { dmgAir: 0, dmgChg: 1, dmgArt: 2, dmgNormal: 3, dmgSlicing: 4, dmgRanged: 5, dmgMorph: 7, dmgLast: 8 };
const SHELL_KIND_OF = { dmgAir: 1, dmgChg: 2, dmgLast: 3 };
const INDIRECT = { fill: 'gauge', fillLate: 'gauge', gift: 'gauge', noSpFill: 'noSpecial', recoil: 'loading', reload: 'loading', affMorph: 'morph', lateUp: 'late', critEle: 'critical', ferocity: 'negative' };

const total = (rows) => rows.reduce((sum, row) => sum + row.value, 0);
const step = (rows) => { const shown = rows.filter((row) => Math.abs(row.value) > 1e-9); return { rows: shown, total: total(shown) }; };

export function calculation(values, rotation, result) {
  const u = result.used;
  if (!u) return null;
  const { S, terms } = u, counter = rotation.counter;
  const bySkill = (worth) => terms.flatMap(({ skill, sum, value }) => (worth[sum] ? [{ skill, ...worth[sum](value) }] : []));
  const percentOf = (whole) => (value) => ({ value: value * whole, percent: value });
  const points = (value) => ({ value });

  const attackRows = [{ name: 'weapon', value: values.atk }, ...bySkill({
    atkBase: percentOf(values.atk), atkShield: percentOf(values.atk * u.shield), atk: points, atkPerAff: (v) => ({ value: v * Math.max(0, values.crit) }),
  })];
  if (rotation.boost) attackRows.push({ name: 'boost', value: values.atk * rotation.boost * (1 - u.shield), percent: rotation.boost * (1 - u.shield) });
  const attack = step([...attackRows, ...bySkill({ atkAll: percentOf(total(attackRows)) })]);

  const elementRows = u.base ? [{ name: 'weapon', value: u.base }, ...bySkill({
    elePct: percentOf(u.base), elePctSp: (v) => percentOf(u.base)(v * u.specialShare), elePctChg: (v) => percentOf(u.base)(u.mv ? v * u.chg / u.mv : 0),
    ele: points, eleHp: (v) => ({ value: v * (100 + S.hp) }), eleAtk: (v) => ({ value: v * values.atk }),
  })] : [];
  const element = step([...elementRows, { name: 'weakness', value: total(elementRows) * (u.weak - 1), percent: u.weak }]);

  const affinityRows = [{ name: 'weapon', value: values.crit / 100 }, ...bySkill({ aff: points, affWeak: (v) => ({ value: v * u.onWeak }), affLate: (v) => ({ value: v * u.late }) })];
  const affinity = step([...affinityRows, { name: 'capped', value: result.affinity - total(affinityRows) }]);
  const critical = result.parts.critical > 0 ? step([{ name: 'critical', value: 0.25 }, ...bySkill({ critDmg: points })]) : null;

  const specials = result.specials, first = (at) => u.dodged * u.opener[at] + u.dodgedSpecials * rotation.special.opener[at];
  const onPart = (each, listed = each) => ({ each, listed, part: listed ? each / listed : 1 });
  const moves = [
    { name: 'combo', value: u.seconds * rotation.main.rate, times: u.seconds / u.gun, ...onPart(rotation.main.rate * u.gun, rotation.main.listedRate === undefined ? undefined : rotation.main.listedRate * u.gun) },
    ...(counter ? [{ name: 'counter', value: counter.count * counter.mv, times: counter.count, ...onPart(counter.mv, counter.listedMv) }] : []),
    { name: 'special', value: specials * rotation.special.mv, times: specials, ...onPart(rotation.special.mv, rotation.special.listedMv) },
    ...bySkill({ spMv: (v) => ({ value: specials * v, times: specials, ...onPart(v, u.cutZone ? v / u.cutZone : undefined) }) }),
  ];
  const onAll = (whole) => Object.fromEntries(Object.entries(u.bonusShare).map(([sum, share]) => [sum, (v) => percentOf(whole)(v * share)]));
  const faster = (whole) => bySkill({ speed: percentOf(whole) });
  const hitRows = [...moves, ...bySkill({
    ...onAll(u.mv), ...Object.fromEntries(Object.entries(KIND_OF).map(([sum, kind]) => [sum, percentOf(u.inHunt(kind))])),
    dmgSp: percentOf(u.spMv), dmgFirst: percentOf(first(0)), wakeMv: percentOf(rotation.main.opener[0]),
  })];
  const hits = step([...hitRows, ...faster(total(hitRows))]);

  const shot = values.shell / 100, kindOfShell = (i) => (u.seconds * rotation.main.shells[i] + (counter ? counter.count * counter.shells[i] : 0)) * shot;
  const special = specials * rotation.special.shells * values.spShell / 100;
  const shellRows = [
    { name: 'combo', value: u.seconds * rotation.main.shells[0] * shot }, ...(counter ? [{ name: 'counter', value: counter.count * counter.shells[0] * shot }] : []), { name: 'special', value: special },
    ...bySkill({
      ...onAll(kindOfShell(0) + special), dmgArt: percentOf(kindOfShell(0) + special), ...Object.fromEntries(Object.entries(SHELL_KIND_OF).map(([sum, kind]) => [sum, percentOf(kindOfShell(kind))])),
      dmgSp: percentOf(special), dmgFirst: percentOf(first(1) * shot), wakeMv: percentOf(rotation.main.opener[1] * shot),
    }),
  ];
  const shells = step([...shellRows, ...faster(total(shellRows))]);

  const { attack: byAttack, element: byElement, ...extra } = result.parts;
  const landed = byAttack + byElement, sign = result.affinity > 0 ? 'critical' : 'negative', rate = result.affinity > 0 ? critical?.total ?? 0.25 : 0.25, plain = landed * result.affinity * rate;
  const onCriticals = [...new Set(terms.filter((x) => x.sum === 'critEle' || x.sum === 'affMorph').map((x) => x.skill))];
  const own = onCriticals.length === 1 && result.affinity > 0 && !extra.negative && extra.critical > plain ? onCriticals[0] : null;
  const exact = own !== null || Math.abs(extra[sign] - plain) <= Math.abs(plain) * 0.005;
  const sum = step([{ name: 'hits', value: landed }, ...Object.entries(extra).flatMap(([name, value]) => {
    if (name !== sign || !exact) return [{ name, value }];
    const row = { name, value: own === null ? value : plain, affinity: result.affinity, extra: rate };
    return own === null ? [row] : [row, { skill: own, value: value - plain }];
  })]);
  const indirect = new Map(terms.filter((x) => INDIRECT[x.sum] && x.skill !== own).map((x) => [x.skill, INDIRECT[x.sum]]));
  if (S.eleHp) for (const x of terms) if (x.sum === 'hp') indirect.set(x.skill, 'health');
  return { attack, element: u.base ? element : null, affinity, critical, hits, shells: shells.total > 0 ? shells : null, sum, indirect: [...indirect].map(([skill, why]) => ({ skill, why })) };
}
