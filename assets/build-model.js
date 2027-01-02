export const PARTS = ['helm', 'mail', 'gloves', 'belt', 'greaves'];
export const FIGHT_SECONDS = 75;
export const GAUGE = 230;
const DAMAGE_ELEMENTS = ['fire', 'water', 'thunder', 'ice', 'dragon'];

export const PACE = { mvPerSecond: 44.3, specialSeconds: 5, counters: 5, gunFiring: 0.85, redBladeSeconds: 9.5, redBladeRate: 36 };
export const TYPE_PACE = {
  'shield-sword': [0.57, 0.71, 0.68], 'great-sword': [1.31, 1.24, 1.26], hammer: [0.73, 1.18, 0.81], 'long-sword': [0.78, 1.01, 0.79], 'dual-blades': [0.69, 0.79, 0.66],
  lance: [0.84, 0.8, 1.03], 'charge-blade': [1.07, 1.34, 0.96], gunlance: [0.99, 1.05, 1.09], 'switch-axe': [0.83, 0.87, 0.89], 'hunting-horn': [0.77, 0.86, 0.9],
  'insect-glaive': [1.04, 1.02, 1.42], bow: [0.72, 0.94, 0.82], 'light-gun': [0.98, 1.16, 1.24], 'heavy-gun': [0.77, 0.77, 1.21],
};
const ATTACKS = 10, POWER = 36, BLAST = 1.3, BOOST_SECONDS = 15, TEAMMATE = 'shield-sword';
const LASTS = 20;

export const SUMS = ['atkBase', 'atk', 'atkAll', 'ele', 'elePct', 'dmg', 'dmgAir', 'dmgChg', 'dmgArt', 'dmgSp', 'elePctChg',
  'aff', 'affWeak', 'affLate', 'fill', 'fillLate', 'speed', 'critDmg', 'critEle', 'lateUp', 'hp', 'eleHp', 'eleAtk', 'atkPerAff',
  'ferocity', 'recoil', 'reload', 'noSpFill', 'resuscitate', 'coalescence', 'bubble', 'hellfire', 'bleeding', 'blood', 'spMv',
  'dmgFull', 'elePctSp', 'dmgNormal', 'dmgSlicing', 'dmgRanged', 'guardMv',
  'atkShield', 'dmgMorph', 'affMorph', 'dmgLast', 'dmgFirst', 'stunMv', 'stunUp', 'parryMv', 'wakeMv', 'gift'];
const SUM = Object.fromEntries(SUMS.map((k, i) => [k, i]));
const STATUS = { 泡: 'bubble', 鬼: 'hellfire', 堅: 'bleeding', 劫: 'blood' };

export const HEALTH = ['full', 'hit', 'low'];
const PLAY = ['evade', 'reckless', 'stand'];
export const STANCES = PLAY.flatMap((play) => HEALTH.map((hp) => ({ hp, play })));

const listed = (db, key, type, monster) => { const u = db.uptime[key]; return u && ((monster?.elder && (u.elder?.[type] ?? u.elder?.weight)) ?? u[type] ?? u.weight); };

const lands = (db, weapon, what) => {
  const m = db.combos[weapon.type], styles = stylesOf(db, weapon, 20);
  return [...[...m.combos, ...m.sp].filter((c) => (!c.style || styles.includes(c.style)) && (c.v == null || c.v === weapon.v)), ...(weapon.ammo ?? []).map((a) => m.ammo[a.cat])].some((c) => c?.[what]);
};

export function presetUptime(db, effects, key, type, monster) {
  const ailing = effects.skills[key]?.find((x) => x.k === 'atkPerAilment');
  if (ailing) return Math.round(average(ailmentTimes(db, effects, type, ailing.ailment, ailing.chance?.at(-1)), ailing.most.at(-1)) / ailing.most.at(-1) * 100);
  const e = (effects.skills[key] ?? []).find((x) => x.uptime?.[type] !== undefined || x.uptimeOf || x.preset !== undefined);
  return (e?.uptime?.[type] !== undefined ? e.uptime[type] * 100 : listed(db, e?.uptimeOf ?? key, type, monster) ?? e?.preset) ?? null;
}
const uptimeOf = (db, effects, key, ctx) => (ctx.uptime?.[key] ?? presetUptime(db, effects, key, ctx.type, ctx.monster) ?? 100) / 100;

const BY_MOVES = new Set(['dmgAir', 'dmgChg', 'elePctChg', 'dmgArt', 'dmgSp', 'dmgAmmo', 'status', 'recoil', 'reload', 'noSpFill', 'spMv', 'spFill', 'hp', 'atkShield', 'dmgMorph', 'affMorph', 'dmgLast', 'dmgFirst', 'stunUp', 'parryMv', 'wakeMv', 'gift']);

export function partTimeSkills(db, effects, weapon, monster, health, ailments = []) {
  const out = [];
  for (const [key, all] of Object.entries(effects.skills)) {
    const own = all.filter((e) => !BY_MOVES.has(e.k) && (e.k !== 'stunMv' || lands(db, weapon, 'stun')) && (!e.ownAilment || e.ailment === weapon.ele || (e.ailment === 'any' && AILMENTS.includes(weapon.ele))) && (DAMAGE_ELEMENTS.includes(weapon.ele) || !/^ele|^critEle/.test(e.k)) && (!e.types || e.types.includes(weapon.type)) && (!e.e || e.e === weapon.ele) && !(e.ailment && e.ailment !== 'any' && e.ailment !== weapon.ele && !ailments.includes(e.ailment)));
    if (!own.length || db.uptime[own[0].uptimeOf ?? key]?.fixed || !db.skills.some((s) => s.key === key)) continue;
    const blight = own[0].k === 'statusDmg', preset = blight ? null : presetUptime(db, effects, key, weapon.type, monster);
    if (!blight && preset === null) continue;
    const never = own.some((e) => e.roar) && monster?.roar === false ? 'roar' : own.map((e) => e.ailment).find((a) => a && monster?.immune?.includes(a))
      ?? (own.every((e) => (e.hp && !e.hp.includes(health)) || (e.k === 'eleHp' && health !== 'full')) ? 'health' : null);
    out.push({ key, preset, never });
  }
  return out;
}

export const SITUATIONAL = ['火場怪力', '無傷', '怨恨', '轉禍為福'];

export const AILMENTS = ['poison', 'paralysis', 'sleep', 'blast'];

export function ailmentTimes(db, effects, type, ailment, extraChance = 0) {
  const { chance, value, first, growth, weapon } = effects.ailments;
  const basic = (db.combos[type]?.combos ?? []).filter((c) => !c.style && !c.counter && !c.pace && c.hits);
  if (!basic.length || !weapon[type]) return [];
  const best = basic.reduce((a, b) => (b.mv / beatsOf(b) > a.mv / beatsOf(a) ? b : a));
  const real = TYPE_PACE[type].reduce((sum, x) => sum + x, 0) / TYPE_PACE[type].length;
  const total = PACE.mvPerSecond * real * FIGHT_SECONDS * best.hits / best.mv * Math.min(1, chance + extraChance) * value * weapon[type];
  const times = [];
  for (let step = first, sum = first; sum < total; step *= growth[ailment], sum += step) times.push(sum / total);
  return times;
}
const average = (times, most) => times.slice(0, most).reduce((sum, t) => sum + 1 - t, 0);

function skillEntries(db, effects, key, ctx, stance) {
  if (ctx.ignore?.has(key)) return null;
  const rows = [];
  for (const e of effects.skills[key] ?? []) {
    if (e.types && !e.types.includes(ctx.type)) continue;
    if (e.e && e.e !== ctx.ele) continue;
    if (e.group && !ctx.group) continue;
    if (e.roar && ctx.monster?.roar === false) continue;
    const ailment = e.ailment === 'any' ? AILMENTS.find((a) => a === ctx.ailment) : e.ailment;
    if (e.ailment && (!ailment || ctx.monster?.immune?.includes(ailment))) continue;
    if (e.ailment && ailment !== ctx.ailment && !(ctx.ailments.includes(ailment) && !e.ownAilment)) continue;
    if (e.hp && !e.hp.includes(stance.hp)) continue;
    if (e.k === 'eleHp' && stance.hp !== 'full') continue;
    if (e.play === 'stand' && stance.play !== 'stand') continue;
    if (e.play === 'evade' && stance.play === 'stand') continue;
    if (e.perfectEvade && stance.play !== 'evade') continue;
    if (e.noPerfectEvade && stance.play === 'evade') continue;
    const up = uptimeOf(db, effects, key, ctx);
    const source = ailment === ctx.ailment ? ctx.type : TEAMMATE;
    const elemental = DAMAGE_ELEMENTS.includes(ctx.ele);
    const add = (sum, f = 1) => rows.push([SUM[sum], e.v.map((v) => v * f)]);
    switch (e.k) {
      case 'atkPerAilment': {
        const counted = e.v.map((v, i) => average(ailmentTimes(db, effects, source, ailment, e.chance?.[i]), e.most[i])), set = ctx.uptime?.[key];
        rows.push([SUM.atk, e.v.map((v, i) => v * (set === undefined ? counted[i] : set / 100 * e.most[i]))]);
        break;
      }
      case 'gift': rows.push([SUM.gift, e.v.map((v, i) => v * GAUGE * Math.min(e.most[i], ailmentTimes(db, effects, source, ailment).length))]); break;
      case 'wakeMv': add(e.k, 2 * ailmentTimes(db, effects, ctx.type, ailment).length); break;
      case 'parryMv': rows.push([SUM.parryMv, e.v.map((v) => (ctx.monster?.power ?? POWER) + v)]); break;
      case 'stunMv': add(e.k, up); break;
      case 'spMv': add(e.k, zonesOf(db, ctx)[0]); break;
      case 'atk': case 'atkBase': case 'atkAll': case 'aff': case 'speed': add(e.k, up); break;
      case 'dmg': add(e.gaugeFull ? 'dmgFull' : 'dmg', up); break;
      case 'ele': case 'eleHp': case 'eleAtk': case 'critEle': if (elemental) add(e.k, up); break;
      case 'elePct': if (elemental) add(key === '屬性攻擊強化【SP】' ? 'elePctSp' : 'elePct', up); break;
      case 'elePctChg': if (elemental) add(e.k); break;
      case 'dmgAmmo': add({ normal: 'dmgNormal', slicing: 'dmgSlicing', ranged: 'dmgRanged' }[e.ammo]); break;
      case 'guardMv': rows.push([SUM.guardMv, e.v.map((v) => ATTACKS * up * ((ctx.monster?.power ?? POWER) + v))]); break;
      case 'spFill': add(e.late ? 'fillLate' : 'fill'); break;
      case 'status': add(STATUS[e.id]); break;
      case 'statusDmg': add(key === '死裡逃生' ? 'resuscitate' : 'coalescence'); break;
      default: if (e.k in SUM) add(e.k);
    }
  }
  return rows.length && rows.some(([, v]) => v.some((x) => x)) ? rows : null;
}

export function skillsLeftOut(db, effects) {
  const reasonOf = new Map(Object.entries(effects.notCounted).flatMap(([reason, keys]) => keys.map((key) => [key, reason])));
  const groups = new Map(Object.keys(effects.notCounted).filter((reason) => reason !== 'defence').map((reason) => [reason, []]));
  for (const s of db.skills) {
    if (effects.skills[s.key]) continue;
    const reason = reasonOf.get(s.key) ?? (/damage|attack power|affinity|element value/i.test(s.desc.join(' ')) ? 'unknown' : 'defence');
    if (reason !== 'defence') groups.set(reason, [...groups.get(reason) ?? [], s.name]);
  }
  return [...groups].filter(([, names]) => names.length).map(([reason, names]) => ({ reason, names }));
}

export function levelsAt(skills, grade, sc = 0) {
  const out = [];
  for (const k of skills) {
    if (k.sc && sc < k.sc) continue;
    let lv = 0;
    k.at.forEach((g, i) => { if (grade >= g) lv = Math.max(lv, k.lv[i]); });
    if (lv) out.push([k.s, lv]);
  }
  return out;
}

export function softSpots(db, monster) {
  const middle = (i) => { const all = db.monsters.flatMap((m) => (m.soft ? [m.soft[i]] : [])).sort((a, b) => a - b); return all[all.length >> 1] ?? 100; };
  return [...(monster?.soft ?? [0, 1, 2].map(middle)).map((x) => x / 100), BLAST];
}

export const zonesOf = (db, ctx) => (ctx.zone ? Array(4).fill(ctx.zone) : softSpots(db, ctx.monster));

function onZones(c, zones) {
  const first = c.first && [c.first[0] * zones[(c.first[2] ?? 1) - 1], c.first[1]];
  return { ...c, listedMv: c.mv, ...Object.fromEntries(Object.entries(c.kinds ?? {}).map(([name, values]) => [name, values.reduce((sum, v, i) => sum + v * zones[i], 0)])), ...(first && { first }) };
}

export function buildContext(db, effects, ctx) {
  const guards = (ctx.uptime?.['屹立不倒'] ?? listed(db, '屹立不倒', ctx.type)) > 0;
  const reckless = db.skills.findIndex((s) => s.key === '果敢');
  const stances = STANCES.filter((s) => (ctx.hp === 'any' || s.hp === ctx.hp) && (s.play !== 'stand' || guards));
  const tables = db.skills.map((s) => stances.map((st) => skillEntries(db, effects, s.key, ctx, st)));
  const used = db.skills.map((s, i) => i).filter((i) => tables[i].some(Boolean) || ctx.want?.has(i) || i === reckless);
  const local = new Map(used.map((id, i) => [id, i]));
  const need = used.map((id) => { const n = effects.skills[db.skills[id].key]?.find((e) => e.need)?.need; return n ? local.get(db.skills.findIndex((s) => s.key === n)) ?? -2 : -1; });
  const twoSided = new Set(['aff', 'affWeak', 'affLate', 'lateUp', 'fill', 'fillLate', 'noSpFill', 'affMorph', 'gift'].map((k) => SUM[k]));
  const mixed = new Set(used.filter((id) => id === reckless || tables[id].some((rows) => rows?.some(([sum, v]) => twoSided.has(sum) || v.some((x, l) => x < (v[l - 1] ?? 0))))));

  const stones = new Map();
  if (ctx.driftstones !== false) for (const d of db.driftstones) if (ctx.events || !d.event) for (const s of d.skills) if (local.has(s) && !ctx.skillsOut?.has(s)) stones.set(s, [...(stones.get(s) ?? []), d.name]);

  const parts = PARTS.map((part) => {
    const all = db.armor[part].map((piece, index) => ({
      index, slots: ctx.driftstones === false ? 0 : piece.slots.filter((g) => ctx.armorGrade >= g).length,
      skills: levelsAt(piece.skills, ctx.armorGrade).filter(([s]) => local.has(s)),
      open: (db.sets.find((s) => s.key === piece.set)?.unlock ?? 1) <= ctx.armorGrade,
    })).filter((p) => p.open && !ctx.exclude?.has(`${part}:${db.armor[part][p.index].set}`)
      && !(ctx.skillsOut?.size && levelsAt(db.armor[part][p.index].skills, ctx.armorGrade).some(([s]) => ctx.skillsOut.has(s))));
    const beats = (a, b) => {
      let spare = a.slots - b.slots;
      if (spare < 0) return false;
      const la = new Map(a.skills), lb = new Map(b.skills);
      for (const id of mixed) if ((la.get(id) ?? 0) !== (lb.get(id) ?? 0)) return false;
      for (const [id, lv] of lb) { const miss = lv - (la.get(id) ?? 0); if (miss > 0) { if (!stones.has(id)) return false; spare -= miss; } }
      return spare >= 0;
    };
    return ctx.keepAll ? all : all.filter((b, i) => !all.some((a, j) => i !== j && beats(a, b) && (!beats(b, a) || j < i)));
  });
  const share = (key) => uptimeOf(db, effects, key, ctx);
  const shares = {
    weakSpot: share('弱點特效'), late: share('力量解放'), perSpecial: ctx.uptime?.['屬性攻擊強化【SP】'] === undefined ? LASTS / FIGHT_SECONDS / share('屬性攻擊強化【SP】') : 1e6,
    blights: ['死裡逃生', '轉禍為福'].map((key) => (ctx.uptime?.[key] === undefined ? blightUptimes(db, key) : Array.from({ length: 16 }, (_, m) => (m ? ctx.uptime[key] / 100 : 0)))),
  };
  return { ctx, shares, stances, used, local, need, tables, parts, stones, reckless, elemental: DAMAGE_ELEMENTS.includes(ctx.ele) };
}

function blightUptimes(db, key) {
  const u = db.uptime[key], ids = Object.keys(STATUS);
  const own = Array.from({ length: 16 }, (_, m) => (u[ids.filter((_, i) => m >> i & 1).join('')]
    ?? u[['泡', '鬼', '劫', '堅'].filter((c) => m >> ids.indexOf(c) & 1).join('')] ?? null));
  return own.map((v, m) => (m === 0 ? 0 : (v ?? Math.max(...own.map((x, k) => (k && (k & m) === k ? x ?? 0 : 0)))) / 100));
}

const RECOIL_STEPS = [4, 4, 4, 4, 3, 3, 3, 2, 2, 1, 0, 0, 0, 0];
const STEP_START = [10, 9, 7, 4, 0];
export function gunStep(step, level, what, type, ammo) {
  if (!level) return step;
  if (type === 'heavy-gun' && step === 2 && level === 3 && (['cluster', 'sticky', 'pierce'].includes(ammo.cat)
    || (ammo.cat === 'wyvern' && ammo.n >= 2) || (ammo.cat === 'spread' && ammo.n >= 7) || (ammo.cat === 'slicing' && what === 'reload'))) return 1;
  return RECOIL_STEPS[STEP_START[step] + level];
}

const beatsOf = (c) => { const spins = Number(/^spin ×(\d+)$/.exec(c.steps.find((s) => /^spin ×/.test(s)) ?? '')?.[1] ?? 0); return c.n - spins + spins / 4; };
const EVADES = /^(evade|back-?step|quickstep|perfect-evade)/;
const shellsOf = (c, type) => (type === 'gunlance' ? [c.art, c.artAir ?? 0, c.artChg ?? 0, c.last ?? 0] : [0, 0, 0, 0]);
const boostShells = (c, [all, ...rest]) => [(all + (c.extraShells ?? 0)) * (c.shellBoost ?? 1), ...rest.map((x) => x * (c.shellBoost ?? 1))];
const boostThrusts = (c, rest) => (c.thrustBoost ? { ...rest, mv: rest.mv * c.thrustBoost, air: rest.air * c.thrustBoost, chg: rest.chg * c.thrustBoost } : rest);
const thrustsOf = (c, [mv, air, chg]) => ({ ...c, mv: c.mv - mv, air: c.air - air, chg: c.chg - chg, art: c.art - mv, last: mv ? 0 : c.last });
const shares = (c, ammo) => [c.air, c.chg, c.art, ammo === 'normal' ? c.mv : 0, ammo === 'slicing' ? c.mv : 0, ['normal', 'pierce', 'spread'].includes(ammo) ? c.mv : 0, c.shield ?? 0, c.morph ?? 0, c.last ?? 0, c.stun ?? 0];
const openerOf = (c, type) => { const [mv, art] = c.first ?? [0, 0]; return type === 'gunlance' && art ? [0, mv] : [mv, 0]; };

export function comboSeconds(db, type, combo, style = combo.style, pace = PACE) {
  const worth = (c) => (type === 'gunlance' ? c.mv - c.art * (1 - (db.combos.gunlance.worth ?? 1)) : c.mv), real = TYPE_PACE[type][style ?? 0], perSecond = pace.mvPerSecond;
  if (combo.pace) return combo.mv / (perSecond * combo.pace * real);
  const best = Math.max(...db.combos[type].combos.filter((c) => !c.style && !c.counter && !c.pace).map((c) => worth(c) / beatsOf(c)));
  let rate = perSecond * Math.sqrt(worth(combo) / beatsOf(combo) / best);
  if (type === 'long-sword' && style === 2 && !combo.counter) rate += (pace.redBladeRate - rate) * pace.redBladeSeconds / FIGHT_SECONDS;
  return worth(combo) / (rate * real);
}

export function rotations(db, weapon, style, options = {}) {
  const pace = { ...PACE, ...options }, m = db.combos[weapon.type], spots = options.zones ?? softSpots(db, null), zones = weapon.type === 'gunlance' ? [...spots.slice(0, 3), 1] : spots;
  const fits = (c) => c.v == null || c.v === weapon.v;
  const own = m.sp.filter((c) => style && c.style === style), special = (own.length ? own : m.sp.filter((c) => !c.style && fits(c))).map((c) => onZones(c, zones)).reduce((a, b) => (b.mv > a.mv ? b : a));
  const spShells = shellsOf(special, weapon.type), spRest = thrustsOf(special, spShells);
  const sp = { mv: spRest.mv, listedMv: special.listedMv - spShells[0], cat: shares(spRest), shells: spShells[0], opener: openerOf(special, weapon.type), name: special.names.join(', ') };
  if (weapon.ammo) {
    const magazines = weapon.ammo.map((a) => {
      const shot = onZones(m.ammo[m.ammo[a.cat] ? a.cat : 'status'], zones);
      const cat = ['sleep', 'poison', 'paralysis'].includes(a.cat) ? 'status' : a.cat;
      const mag = { mv: shot.mv * a.n, listedMv: shot.listedMv * a.n, sp: shot.sp * a.n, air: 0, chg: 0, art: shot.art * a.n, last: shot.mv, stun: (shot.stun ?? 0) * a.n };
      const seconds = (rec, rel) => (db.frames.reload[gunStep(a.rel, rel, 'reload', weapon.type, a)] + a.n * db.frames.recoil[gunStep(a.rec, rec, 'recoil', weapon.type, a)]) / 60 / pace.gunFiring / TYPE_PACE[weapon.type][style];
      return { mv: mag.mv, listedMv: mag.listedMv, sp: mag.sp, cat: shares(mag, cat), seconds, opener: shot.first?.[0] ?? 0 };
    });
    const sum = (of) => magazines.reduce((total, x) => total + of(x), 0);
    const cycle = (rec, rel) => sum((x) => x.seconds(rec, rel)), t = cycle(0, 0), gun = [];
    for (let rec = 0; rec < 4; rec++) for (let rel = 0; rel < 4; rel++) gun.push(t / cycle(rec, rel));
    const main = { rate: sum((x) => x.mv) / t, listedRate: sum((x) => x.listedMv) / t, gauge: sum((x) => x.sp) / t, cat: magazines[0].cat.map((_, i) => sum((x) => x.cat[i]) / t), shells: [0, 0, 0, 0], opener: [sum((x) => x.opener) / magazines.length, 0], name: [...new Set(weapon.ammo.map((a) => a.name))].join(' → ') };
    return [{ main, counter: null, special: sp, gun, evades: false, perfect: false, dodges: pace.counters, parries: 0, boost: 0 }];
  }
  const inStyle = (n) => m.combos.filter((c) => (weapon.arrow ? weapon.arrow.includes(c.v) : c.style === n && fits(c)));
  const list = inStyle(style);
  if (!list.some((c) => !c.counter)) list.push(...inStyle(0).filter((c) => !c.counter));
  const timed = list.map((listed) => {
    const t = comboSeconds(db, weapon.type, listed, style, pace), c = { ...onZones(listed, zones), last: weapon.type === 'gunlance' ? listed.last : (listed.last ?? 0) * zones[3] };
    const plain = shellsOf(c, weapon.type), rest = boostThrusts(c, thrustsOf(c, plain)), shells = boostShells(c, plain);
    return { c: rest, listedMv: (c.listedMv - plain[0]) * (c.thrustBoost ?? 1), rate: rest.mv / t, t, gauge: c.sp / t, cat: shares(rest, weapon.type === 'bow' ? 'bow' : null).map((x) => x / t), shells: shells.map((x) => x / t), opener: openerOf(c, weapon.type), name: c.names.join(' → '), shellBoost: c.shellBoost ?? 1, evades: c.steps.some((s) => EVADES.test(s)), perfect: c.steps.some((s) => /^(perfect-evade|quickstep-evade)/.test(s)) };
  });
  const yields = (x) => [x.rate, x.gauge, ...x.cat, ...x.shells, ...x.opener, x.c.parry ? 1 : 0, x.c.counter && !x.c.dodge ? 0 : 1];
  const keep = (l) => l.filter((a, i) => !l.some((b, j) => i !== j && (!b.evades || a.evades) && (!b.perfect || a.perfect) && yields(b).every((x, k) => x >= yields(a)[k])
    && (yields(b).some((x, k) => x > yields(a)[k]) || j < i)));
  const guarded = pace.counters * Math.min(BOOST_SECONDS, FIGHT_SECONDS / (pace.counters + 1)) / FIGHT_SECONDS;
  const mains = keep(timed.filter((x) => !x.c.counter));
  const counters = pace.counters > 0 ? keep(timed.filter((x) => x.c.counter)) : [];
  const out = [];
  for (const a of mains) for (const b of [null, ...counters]) {
    if (b && !b.c.parry && !(b.c.dodge && b.opener.some((x, k) => x > a.opener[k])) && b.rate <= a.rate && [...b.cat, ...b.shells].every((x, k) => x <= [...a.cat, ...a.shells][k])) continue;
    const count = b ? Math.min(pace.counters, Math.floor(FIGHT_SECONDS / 2 / b.t)) : 0;
    out.push({
      main: { rate: a.rate, listedRate: a.listedMv / a.t, gauge: a.gauge, cat: a.cat, shells: a.shells, opener: a.opener, name: a.name },
      counter: b && { limited: !!b.c.limited, count, seconds: b.t, mv: b.c.mv, listedMv: b.listedMv, sp: b.c.sp, cat: b.cat.map((x) => x * b.t), shells: b.shells.map((x) => x * b.t), opener: b.opener, name: b.name },
      special: a.shellBoost > 1 ? { ...sp, shells: sp.shells * a.shellBoost } : sp, gun: Array(16).fill(1), evades: a.evades || !!b?.evades, perfect: a.perfect || !!b?.perfect, dodges: !b ? pace.counters : b.c.dodge ? count : 0, parries: b?.c.parry ? count : 0, boost: (a.c.boost ?? 0) * guarded,
    });
  }
  return out;
}

const NO_COUNTER = { count: 0, seconds: 0, mv: 0, sp: 0, cat: Array(10).fill(0), shells: [0, 0, 0, 0], opener: [0, 0] };

export const playable = (rot, stance) => !(stance.play === 'stand' && rot.evades) && !(stance.play !== 'evade' && rot.perfect);

export function weaponValues(db, weapon, grade, level, sc, fixed = []) {
  const i = (grade - 1) * 5 + level - 1;
  const shell = db.combos[weapon.type].fixed?.[grade - 1] ?? 0;
  const base = { atk: weapon.atk[i], ele: weapon.eleVal?.[i] ?? 0, crit: weapon.aff?.[i] ?? 0, shell, spShell: shell * (grade >= 8 ? 1.1 : grade >= 6 ? 1.05 : 1), choices: [] };
  let list = [base];
  const table = weapon.sc ? db.sc[weapon.sc] : {};
  for (let l = 1; l <= sc; l++) {
    const row = table[l];
    if (!row || l === 5) continue;
    let opts = l % 5 ? [row] : row;
    const want = fixed[l / 5 - 2];
    if (l % 5 === 0 && want && opts.some((o) => o[0] === want)) opts = opts.filter((o) => o[0] === want);
    list = list.flatMap((v) => opts.map(([k, n]) => ({ ...v, [k]: v[k] + n, choices: l % 5 ? v.choices : [...v.choices, k] })));
  }
  const seen = new Set();
  return list.filter((v) => { const k = `${v.atk}|${v.ele}|${v.crit}`; return !seen.has(k) && seen.add(k); });
}

export const stylesOf = (db, weapon, sc) => [0, ...(weapon.sc && sc >= 5 && db.sc[weapon.sc]?.[5] ? db.types.find((t) => t.key === weapon.type).styles.map((_, i) => i + 1) : [])];

export function evaluate(db, context, values, rot, stance, levels) {
  const t = context.stances.indexOf(stance), S = Object.fromEntries(SUMS.map((k) => [k, 0])), terms = [];
  const lv = (id) => Math.min(levels.get(id) ?? 0, db.skills[id].max);
  for (const [id] of levels) {
    const i = context.local.get(id), rows = i === undefined ? null : context.tables[id][t];
    if (!rows || !lv(id)) continue;
    if (context.need[i] !== -1 && (context.need[i] === -2 || lv(context.used[context.need[i]]) < 5)) continue;
    for (const [sum, v] of rows) {
      const value = v[Math.min(lv(id), v.length) - 1];
      S[SUMS[sum]] += value;
      if (value) terms.push({ skill: id, sum: SUMS[sum], value });
    }
  }
  const weak = !context.elemental ? 0 : context.ctx.monster ? (context.ctx.monster.weak[context.ctx.ele] ?? 0) / 100 : 1;
  const noFill = S.noSpFill > 0, late = Math.min(1, context.shares.late + S.lateUp);

  const gun = rot.gun[Math.min(3, S.recoil) * 4 + Math.min(3, S.reload)], fill = 1 + S.fill + S.fillLate * late;
  const c = rot.counter ?? NO_COUNTER;
  const free = FIGHT_SECONDS - c.count * c.seconds, spSeconds = context.ctx.specialSeconds ?? PACE.specialSeconds;
  const gauge = rot.main.gauge * gun;
  const specials = noFill ? S.gift / GAUGE : (fill * (c.count * c.sp + gauge * free) + S.gift) / (GAUGE + fill * gauge * spSeconds);
  const seconds = (free - specials * spSeconds) * gun;
  const spMv = specials * (rot.special.mv + S.spMv);
  const mv = c.count * c.mv + seconds * rot.main.rate + spMv;
  const inHunt = (i) => c.count * c.cat[i] + seconds * rot.main.cat[i] + specials * rot.special.cat[i];
  const chg = inHunt(1), shield = mv ? inHunt(6) / mv : 0;
  const opener = rot.counter ? c.opener : rot.main.opener, total = ([a, b]) => a + b;
  const dodgedSpecials = total(rot.special.opener) > total(opener) ? Math.min(specials, rot.dodges) : 0, dodged = rot.dodges - dodgedSpecials;

  const attackWith = (more) => (values.atk * (1 + S.atkBase + more) + S.atk + S.atkPerAff * Math.max(0, values.crit)) * (1 + S.atkAll);
  const attack = attackWith(S.atkShield * shield + rot.boost * (1 - shield)), returned = attackWith(0) * BLAST / 100;
  const pct = 1 + S.elePct + S.elePctSp * Math.min(1, specials * context.shares.perSpecial) + S.elePctChg * (mv ? chg / mv : 0);
  const base = context.elemental ? values.ele : 0;
  const element = base ? (base * pct + S.ele + S.eleHp * (100 + S.hp) + S.eleAtk * values.atk) * weak : 0;

  const onWeak = context.shares.weakSpot;
  const criticals = (more) => {
    let plus = 0, minus = 0, fierce = 0, critEle = 0, affinity = 0;
    for (const w of [0, 1]) for (const l of [0, 1]) {
      const p = (w ? onWeak : 1 - onWeak) * (l ? late : 1 - late);
      const r = Math.min(1, values.crit / 100 + S.aff + more + w * S.affWeak + l * S.affLate);
      affinity += p * r;
      if (r >= 0) { plus += p * r * (0.25 + S.critDmg); critEle += p * r * (1.25 + S.critDmg) * S.critEle; }
      else if (S.ferocity) { minus += p * r * 0.25 * 0.7; fierce -= p * r * S.ferocity * 0.3; }
      else minus += p * r * 0.25;
    }
    return { plus, minus, fierce, critEle, affinity };
  };
  const { plus, minus, fierce, critEle, affinity } = criticals(0), morphed = criticals(S.affMorph);

  const mask = (S.bubble > 0) | (S.hellfire > 0) << 1 | (S.bleeding > 0) << 2 | (S.blood > 0) << 3, [re, co] = context.shares.blights;
  const bonus = S.dmg + S.dmgFull * (noFill ? 0.5 : 1) + S.resuscitate * re[mask] + S.coalescence * co[mask];
  const kinds = [S.dmgAir, S.dmgChg, S.dmgArt, S.dmgNormal, S.dmgSlicing, S.dmgRanged, 0, S.dmgMorph, S.dmgLast, 0];
  const land = (values, cat, times) => values * (1 + bonus) + times * kinds.reduce((sum, b, i) => sum + b * cat[i], 0);
  const moves = {
    combo: land(seconds * rot.main.rate, rot.main.cat, seconds) + S.wakeMv * rot.main.opener[0] + (rot.counter ? 0 : S.dmgFirst * dodged * opener[0]),
    counter: land(c.count * c.mv, c.cat, c.count) + (rot.counter ? S.dmgFirst * dodged * opener[0] : 0),
    special: land(spMv, rot.special.cat, specials) + S.dmgSp * spMv + S.dmgFirst * dodgedSpecials * rot.special.opener[0],
  };
  const shot = values.shell * (1 + S.speed) / 100;
  const burst = ([all, air, chg, last], times) => times * (all * (1 + bonus + S.dmgArt) + S.dmgAir * air + S.dmgChg * chg + S.dmgLast * last) * shot;
  const shells = {
    combo: burst(rot.main.shells, seconds) + (S.wakeMv * rot.main.opener[1] + (rot.counter ? 0 : S.dmgFirst * dodged * opener[1])) * shot,
    counter: burst(c.shells, c.count) + (rot.counter ? S.dmgFirst * dodged * opener[1] * shot : 0),
    special: specials * rot.special.shells * (1 + bonus + S.dmgArt + S.dmgSp) * values.spShell * (1 + S.speed) / 100 + S.dmgFirst * dodgedSpecials * rot.special.opener[1] * shot,
  };
  const landed = moves.combo + moves.counter + moves.special, scale = landed * (1 + S.speed) / 100, both = (attack + element) * scale;
  const morph = inHunt(7) * (1 + bonus + S.dmgMorph) * (1 + S.speed) / 100, own = base * weak * pct;
  const parts = {
    attack: attack * scale, element: element * scale,
    critical: both * plus + own * critEle * scale + ((attack + element) * (morphed.plus - plus) + own * (morphed.critEle - critEle)) * morph,
    negative: both * minus + (attack + element) * (morphed.minus - minus) * morph, ferocity: both * fierce + (attack + element) * (morphed.fierce - fierce) * morph,
    shells: shells.combo + shells.counter + shells.special,
    stunning: (attack + element) * S.stunMv * (1 + S.stunUp) * inHunt(9) * (1 + bonus) * (1 + S.speed) * BLAST / 100,
    reflection: returned * S.guardMv, retaliation: returned * S.parryMv * rot.parries,
  };
  const apart = parts.shells + parts.stunning + parts.reflection + parts.retaliation;
  const damage = Object.values(parts).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(moves)) moves[k] = (landed && moves[k] * (damage - apart) / landed) + shells[k];
  for (const k of ['stunning', 'reflection', 'retaliation']) moves[k] = parts[k];
  const used = { S, terms, cutZone: S.spMv ? zonesOf(db, context.ctx)[0] : 1, weak, late, onWeak, gun, seconds, spSeconds, spMv, mv, shield, chg, inHunt, opener, dodged, dodgedSpecials, landed, base, bonusShare: { dmg: 1, dmgFull: noFill ? 0.5 : 1, resuscitate: re[mask], coalescence: co[mask] }, specialShare: Math.min(1, specials * context.shares.perSpecial) };
  return { damage, parts, moves, attack, element, affinity, specials, mv, noFill, used };
}

export function packContext(db, context) {
  const { used, stances, tables, need, parts, stones, ctx } = context, out = [];
  const { weakSpot, late, perSpecial, blights: [re, co] } = context.shares;
  out.push(used.length, stances.length, SUMS.length, weakSpot, late,
    !context.elemental ? 0 : ctx.monster ? (ctx.monster.weak[ctx.ele] ?? 0) / 100 : 1, FIGHT_SECONDS, GAUGE, ctx.specialSeconds ?? PACE.specialSeconds, context.local.get(context.reckless) ?? -1, perSpecial, ...re, ...co);
  stances.forEach((s) => out.push(PLAY.indexOf(s.play)));
  used.forEach((id, i) => out.push(db.skills[id].max, stones.has(id) ? 1 : 0, need[i], Math.min(ctx.want?.get(id) ?? 0, db.skills[id].max)));
  used.forEach((id) => stances.forEach((_, t) => {
    const rows = tables[id][t] ?? [];
    out.push(rows.length);
    for (const [sum, v] of rows) { out.push(sum); for (let l = 0; l < 5; l++) out.push(v[Math.min(l, v.length - 1)]); }
  }));
  for (const list of parts) {
    out.push(list.length);
    for (const p of list) { out.push(p.slots, p.skills.length); for (const [s, lv] of p.skills) out.push(context.local.get(s), lv); }
  }
  return Float64Array.from(out);
}

export function packWeapon(context, levels, values, rots) {
  const own = levels.filter(([s]) => context.local.has(s)), out = [own.length];
  for (const [s, lv] of own) out.push(context.local.get(s), lv);
  out.push(values.length);
  for (const v of values) out.push(v.atk, context.elemental ? v.ele : 0, v.crit, v.shell, v.spShell);
  out.push(rots.length);
  for (const r of rots) {
    const c = r.counter ?? NO_COUNTER;
    out.push(context.stances.reduce((m, s, i) => m | (playable(r, s) ? 1 << i : 0), 0), r.main.rate, r.main.gauge, ...r.main.cat, ...r.main.shells, ...r.main.opener,
      c.count, c.seconds, c.mv, c.sp, ...c.cat, ...c.shells, ...c.opener, r.special.mv, ...r.special.cat, r.special.shells, ...r.special.opener, r.dodges, r.parries, r.boost, r.counter ? 1 : 0, ...r.gun);
  }
  return Float64Array.from(out);
}

export function unpack(db, context, values, rots, r, weaponLevels) {
  const pieces = PARTS.map((part, i) => { const p = context.parts[i][r[4 + i]]; return p && { part, piece: db.armor[part][p.index], slots: p.slots, skills: p.skills, stones: [] }; });
  const fill = Array.from(r.slice(10, 10 + r[9]), (i) => context.used[i]).sort((a, b) => a - b);
  for (const p of pieces) if (p) p.stones = fill.splice(0, p.slots);
  const levels = new Map();
  const add = (s, n) => levels.set(s, (levels.get(s) ?? 0) + n);
  weaponLevels.forEach(([s, n]) => add(s, n));
  for (const p of pieces) if (p) { p.skills.forEach(([s, n]) => add(s, n)); p.stones.forEach((s) => add(s, 1)); }
  return { damage: r[0], stance: context.stances[r[1]], values: values[r[2]], rotation: rots[r[3]], pieces, levels };
}
