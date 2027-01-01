/* Best build: turns the database into numbers.
 *
 * Everything here is plain JavaScript with no page access. It is used by the
 * worker, by build.html and by tools/build.test.mjs. The search itself is in
 * engine/src/lib.rs; `evaluate` below is a separate, readable version of the
 * same damage formula, used to show results and to test the engine.
 */

export const PARTS = ['helm', 'mail', 'gloves', 'belt', 'greaves'];
export const FIGHT_SECONDS = 75;
export const GAUGE = 230; // points in a full Special Gauge
const DAMAGE_ELEMENTS = ['fire', 'water', 'thunder', 'ice', 'dragon'];

/* mhn.quest has no animation times for melee weapons, so these are estimates.
 * About 3600 motion values in 75 s with two specials fits the site's own uptimes. */
export const PACE = { mvPerSecond: 44.3, specialSeconds: 5, counters: 5, gunFiring: 0.85, redBladeSeconds: 9.5, redBladeRate: 36 };
/* gunFiring: share of the hunt a bowgun fires or reloads; the rest goes on moving and aiming.
 * redBlade*: Spirit Reckoning needs the red spirit gauge first, built up with the plain combo. */
const ATTACKS = 10, POWER = 36; // estimates: attacks of the monster that could be guarded in a hunt, and their strength if no monster is chosen
const LASTS = 20; // seconds Elemental Release lasts after each special

/* Sums the engine keeps for a set. The order is shared with engine/src/lib.rs. */
export const SUMS = ['atkBase', 'atk', 'atkAll', 'ele', 'elePct', 'dmg', 'dmgAir', 'dmgChg', 'dmgArt', 'dmgSp', 'elePctChg',
  'aff', 'affWeak', 'affLate', 'fill', 'fillLate', 'speed', 'critDmg', 'critEle', 'lateUp', 'hp', 'eleHp', 'eleAtk', 'atkPerAff',
  'ferocity', 'recoil', 'reload', 'noSpFill', 'resuscitate', 'coalescence', 'bubble', 'hellfire', 'bleeding', 'blood', 'spMv',
  'dmgFull', 'elePctSp', 'dmgNormal', 'dmgSlicing', 'dmgRanged', 'guardMv'];
const SUM = Object.fromEntries(SUMS.map((k, i) => [k, i]));
const STATUS = { 泡: 'bubble', 鬼: 'hellfire', 堅: 'bleeding', 劫: 'blood' };

/* How the hunter stands in the fight. A stance decides which skills can be active together. */
export const HEALTH = ['full', 'hit', 'low'];
const PLAY = ['evade', 'reckless', 'stand'];
export const STANCES = PLAY.flatMap((play) => HEALTH.map((hp) => ({ hp, play })));

/* ------------------------------------------------------------------ */
/* Skills                                                              */
/* ------------------------------------------------------------------ */

const listed = (db, key, type, monster) => { const u = db.uptime[key]; return u && ((monster?.elder && (u.elder?.[type] ?? u.elder?.weight)) ?? u[type] ?? u.weight); };

/** Share of the hunt a skill is active, in %: the site's value, unless effects.json knows better. null if nobody lists one. */
export function presetUptime(db, effects, key, type, monster) {
  const e = (effects.skills[key] ?? []).find((x) => x.uptime?.[type] !== undefined || x.uptimeOf || x.preset !== undefined);
  return (e?.uptime?.[type] !== undefined ? e.uptime[type] * 100 : listed(db, e?.uptimeOf ?? key, type, monster) ?? e?.preset) ?? null;
}
/** The same as a factor. What the hunter set on the page goes first. */
const uptimeOf = (db, effects, key, ctx) => (ctx.uptime?.[key] ?? presetUptime(db, effects, key, ctx.type, ctx.monster) ?? 100) / 100;

/* Moves and blights decide how much these count, so there is no percentage to set for them. */
const BY_MOVES = new Set(['dmgAir', 'dmgChg', 'elePctChg', 'dmgArt', 'dmgSp', 'dmgAmmo', 'status', 'recoil', 'reload', 'noSpFill', 'spMv', 'spFill', 'hp']);

/**
 * The skills that are active only part of the hunt for a weapon: [{key, preset, never}].
 * `never` says why a skill does nothing here: 'roar', 'health', or the status the monster is immune to.
 */
export function partTimeSkills(db, effects, weapon, monster, health, ailments = []) {
  const out = [];
  for (const [key, all] of Object.entries(effects.skills)) {
    const own = all.filter((e) => !BY_MOVES.has(e.k) && (DAMAGE_ELEMENTS.includes(weapon.ele) || !/^ele|^critEle/.test(e.k)) && (!e.types || e.types.includes(weapon.type)) && (!e.e || e.e === weapon.ele) && !(e.ailment && e.ailment !== weapon.ele && !ailments.includes(e.ailment)));
    if (!own.length || db.uptime[own[0].uptimeOf ?? key]?.fixed || !db.skills.some((s) => s.key === key)) continue;
    const blight = own[0].k === 'statusDmg', preset = blight ? null : presetUptime(db, effects, key, weapon.type, monster);
    if (!blight && preset === null) continue;
    const never = own.some((e) => e.roar) && monster && !monster.roar ? 'roar' : own.map((e) => e.ailment).find((a) => a && monster?.immune?.includes(a))
      ?? (own.every((e) => (e.hp && !e.hp.includes(health)) || (e.k === 'eleHp' && health !== 'full')) ? 'health' : null);
    out.push({ key, preset, never });
  }
  return out;
}

export const SITUATIONAL = ['火場怪力', '無傷', '怨恨', '死裡逃生', '轉禍為福', '奇襲', '勇猛', '屹立不倒'];

/** What each level of a skill adds to the sums, or null if it does nothing here. */
function skillEntries(db, effects, key, ctx, stance) {
  if (ctx.ignore?.has(key)) return null;
  const rows = [];
  for (const e of effects.skills[key] ?? []) {
    if (e.types && !e.types.includes(ctx.type)) continue;
    if (e.e && e.e !== ctx.ele) continue;
    if (e.group && !ctx.group) continue;
    if (e.roar && ctx.monster && !ctx.monster.roar) continue;
    if (e.ailment && ctx.monster?.immune?.includes(e.ailment)) continue;
    if (e.ailment && e.ailment !== ctx.ailment && !ctx.ailments.includes(e.ailment)) continue;
    if (e.hp && !e.hp.includes(stance.hp)) continue;
    if (e.k === 'eleHp' && stance.hp !== 'full') continue; // counts the health that is left
    if (e.play === 'stand' && stance.play !== 'stand') continue;
    if (e.play === 'evade' && stance.play === 'stand') continue;
    if (e.perfectEvade && stance.play !== 'evade') continue;
    if (e.noPerfectEvade && stance.play === 'evade') continue;
    const up = uptimeOf(db, effects, key, ctx);
    const elemental = DAMAGE_ELEMENTS.includes(ctx.ele);
    const add = (sum, f = 1) => rows.push([SUM[sum], e.v.map((v) => v * f)]);
    switch (e.k) {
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
      // moves of the rotation or states of the formula: the share comes from the fight itself
      default: if (e.k in SUM) add(e.k);
    }
  }
  return rows.length && rows.some(([, v]) => v.some((x) => x)) ? rows : null;
}

/** Skill keys of effects.json that this page leaves out although they mention damage. */
export function skillsLeftOut(db, effects) {
  return db.skills.filter((s) => !effects.skills[s.key]
    && /damage|attack power|affinity|element value/i.test(s.desc.join(' '))
    && !/^(Decreases|Reduces) damage|chance of reducing damage|damage received|Reflection/i.test(s.desc[0] ?? '')).map((s) => s.name);
}

/** Skill levels a piece or weapon gives at a grade. */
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

/* ------------------------------------------------------------------ */
/* What one weapon type and element can wear                           */
/* ------------------------------------------------------------------ */

/**
 * @param ctx {type, ele, ailment, monster, group, ailments[], armorGrade, events, exclude:Set("part:set"), uptime:{skill key: % set by the hunter}, skillsOut:Set(skill id) that must not be on the set, want:Map(skill id -> level) it must have, hp, keepAll: keep pieces that others beat, for the tests}
 */
export function buildContext(db, effects, ctx) {
  const guards = (ctx.uptime?.['屹立不倒'] ?? listed(db, '屹立不倒', ctx.type)) > 0;
  const reckless = db.skills.findIndex((s) => s.key === '果敢');
  const stances = STANCES.filter((s) => (ctx.hp === 'any' || s.hp === ctx.hp) && (s.play !== 'stand' || guards));
  const tables = db.skills.map((s) => stances.map((st) => skillEntries(db, effects, s.key, ctx, st)));
  const used = db.skills.map((s, i) => i).filter((i) => tables[i].some(Boolean) || ctx.want?.has(i) || i === reckless); // Reckless rules out perfect evades even if its damage is set to 0%
  const local = new Map(used.map((id, i) => [id, i]));
  const need = used.map((id) => { const n = effects.skills[db.skills[id].key]?.find((e) => e.need)?.need; return n ? local.get(db.skills.findIndex((s) => s.key === n)) ?? -2 : -1; });
  // More of these is not always better, so they never count towards one piece beating another: affinity
  // works against Critical Ferocity, and a special can be slower than the combo it replaces.
  const twoSided = new Set(['aff', 'affWeak', 'affLate', 'lateUp', 'fill', 'fillLate', 'noSpFill'].map((k) => SUM[k]));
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
  // shares of the hunt that the formula itself needs. Elemental Release's value assumes about two specials;
  // with fewer it is active for less of the hunt, unless the hunter says how much it is
  const shares = {
    weakSpot: share('弱點特效'), late: share('力量解放'), perSpecial: ctx.uptime?.['屬性攻擊強化【SP】'] === undefined ? LASTS / FIGHT_SECONDS / share('屬性攻擊強化【SP】') : 1e6,
    blights: ['死裡逃生', '轉禍為福'].map((key) => (ctx.uptime?.[key] === undefined ? blightUptimes(db, key) : Array.from({ length: 16 }, (_, m) => (m ? ctx.uptime[key] / 100 : 0)))),
  };
  return { ctx, shares, stances, used, local, need, tables, parts, stones, reckless, elemental: DAMAGE_ELEMENTS.includes(ctx.ele) };
}

/* Uptime of Resuscitate and Coalescence for every combination of the four blights. */
function blightUptimes(db, key) {
  const u = db.uptime[key], ids = Object.keys(STATUS);
  const own = Array.from({ length: 16 }, (_, m) => (u[ids.filter((_, i) => m >> i & 1).join('')]
    ?? u[['泡', '鬼', '劫', '堅'].filter((c) => m >> ids.indexOf(c) & 1).join('')] ?? null));
  // the site lists no value for some combinations; the best part of them is a safe floor
  return own.map((v, m) => (m === 0 ? 0 : (v ?? Math.max(...own.map((x, k) => (k && (k & m) === k ? x ?? 0 : 0)))) / 100));
}

/* ------------------------------------------------------------------ */
/* The fight                                                           */
/* ------------------------------------------------------------------ */

const RECOIL_STEPS = [4, 4, 4, 4, 3, 3, 3, 2, 2, 1, 0, 0, 0, 0];
const STEP_START = [10, 9, 7, 4, 0];
export function gunStep(step, level, what, type, ammo) {
  if (!level) return step;
  if (type === 'heavy-gun' && step === 2 && level === 3 && (['cluster', 'sticky', 'pierce'].includes(ammo.cat)
    || (ammo.cat === 'wyvern' && ammo.n >= 2) || (ammo.cat === 'spread' && ammo.n >= 7) || (ammo.cat === 'slicing' && what === 'reload'))) return 1;
  return RECOIL_STEPS[STEP_START[step] + level];
}

/* The hammer's Water Strike lists every spin as a beat of its own; about four fit in one. */
const beatsOf = (c) => { const spins = Number(/^spin ×(\d+)$/.exec(c.steps.find((s) => /^spin ×/.test(s)) ?? '')?.[1] ?? 0); return c.n - spins + spins / 4; };
const EVADES = /^(evade|back-?step|quickstep|perfect-evade)/;
const shares = (c, ammo) => [c.air, c.chg, c.art, ammo === 'normal' ? c.mv : 0, ammo === 'slicing' ? c.mv : 0, ['normal', 'pierce', 'spread'].includes(ammo) ? c.mv : 0];

/**
 * The ways to fight with a weapon in one style: a combo to repeat, an optional counter, and the special.
 * `moves` names them for the page. Rates are per second.
 */
export function rotations(db, weapon, style, options = {}) {
  const pace = { ...PACE, ...options }, m = db.combos[weapon.type];
  const fits = (c) => c.v == null || c.v === weapon.v;
  const own = m.sp.filter((c) => style && c.style === style), special = (own.length ? own : m.sp.filter((c) => !c.style && fits(c))).reduce((a, b) => (b.mv > a.mv ? b : a));
  const sp = { mv: special.mv, cat: shares(special), name: special.names.join(', ') };
  if (weapon.ammo) {
    return weapon.ammo.map((a) => {
      const shot = m.ammo[m.ammo[a.cat] ? a.cat : 'status'];
      const cat = ['sleep', 'poison', 'paralysis'].includes(a.cat) ? 'status' : a.cat;
      const mag = { mv: shot.mv * a.n, sp: shot.sp * a.n, air: 0, chg: 0, art: shot.art * a.n };
      const seconds = (rec, rel) => (db.frames.reload[gunStep(a.rel, rel, 'reload', weapon.type, a)] + a.n * db.frames.recoil[gunStep(a.rec, rec, 'recoil', weapon.type, a)]) / 60 / pace.gunFiring;
      const t = seconds(0, 0), gun = [];
      for (let rec = 0; rec < 4; rec++) for (let rel = 0; rel < 4; rel++) gun.push(t / seconds(rec, rel));
      return { main: { rate: mag.mv / t, gauge: mag.sp / t, cat: shares(mag, cat).map((x) => x / t), name: a.name }, counter: null, special: sp, gun, evades: false, perfect: false };
    });
  }
  const best = Math.max(...m.combos.filter((c) => !c.style && !c.counter).map((c) => c.mv / beatsOf(c)));
  const inStyle = (n) => m.combos.filter((c) => (weapon.arrow ? weapon.arrow.includes(c.v) : c.style === n && fits(c)));
  const list = inStyle(style);
  if (!list.some((c) => !c.counter)) list.push(...inStyle(0).filter((c) => !c.counter)); // the style only adds a counter
  const timed = list.map((c) => {
    let rate = pace.mvPerSecond * Math.sqrt(c.mv / beatsOf(c) / best);
    if (weapon.type === 'long-sword' && style === 2 && !c.counter) rate += (pace.redBladeRate - rate) * pace.redBladeSeconds / FIGHT_SECONDS;
    const t = c.mv / rate;
    return { c, rate, t, gauge: c.sp / t, cat: shares(c, weapon.type === 'bow' ? 'bow' : null).map((x) => x / t), name: c.names.join(' → '), evades: c.steps.some((s) => EVADES.test(s)), perfect: c.steps.some((s) => /^(perfect-evade|quickstep-evade)/.test(s)) };
  });
  // a move that is slower in every respect than another is never worth using
  const keep = (l) => l.filter((a, i) => !l.some((b, j) => i !== j && (!b.evades || a.evades) && (!b.perfect || a.perfect) && b.rate >= a.rate && b.gauge >= a.gauge && b.cat.every((x, k) => x >= a.cat[k])
    && (b.rate > a.rate || b.gauge > a.gauge || b.cat.some((x, k) => x > a.cat[k]) || j < i)));
  const mains = keep(timed.filter((x) => !x.c.counter));
  const counters = pace.counters > 0 ? keep(timed.filter((x) => x.c.counter)) : [];
  const out = [];
  for (const a of mains) for (const b of [null, ...counters]) {
    if (b && b.rate <= a.rate && b.cat.every((x, k) => x <= a.cat[k])) continue;
    out.push({
      main: { rate: a.rate, gauge: a.gauge, cat: a.cat, name: a.name },
      counter: b && { limited: !!b.c.limited, count: Math.min(pace.counters, Math.floor(FIGHT_SECONDS / 2 / b.t)), seconds: b.t, mv: b.c.mv, sp: b.c.sp, cat: b.cat.map((x) => x * b.t), name: b.name },
      special: sp, gun: Array(16).fill(1), evades: a.evades || !!b?.evades, perfect: a.perfect || !!b?.perfect,
    });
  }
  return out;
}

/** Whether the rotation can be played in the stance. */
export const playable = (rot, stance) => !(stance.play === 'stand' && rot.evades) && !(stance.play !== 'evade' && rot.perfect);

/* ------------------------------------------------------------------ */
/* The weapon                                                          */
/* ------------------------------------------------------------------ */

/** Attack, element and affinity for every choice of Style Customization bonuses up to a level. */
export function weaponValues(db, weapon, grade, level, sc, fixed = []) {
  const i = (grade - 1) * 5 + level - 1;
  const base = { atk: weapon.atk[i], ele: weapon.eleVal?.[i] ?? 0, crit: weapon.aff?.[i] ?? 0, choices: [] };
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

/** Styles the weapon can use: 0 is no style. Weapons without Style Customization have none. */
export const stylesOf = (db, weapon, sc) => [0, ...(weapon.sc && sc >= 5 && db.sc[weapon.sc]?.[5] ? db.combos[weapon.type].styles.map((_, i) => i + 1) : [])];

/* ------------------------------------------------------------------ */
/* The damage of one set, written out                                  */
/* ------------------------------------------------------------------ */

/**
 * Damage of a set in one fight.
 * @param levels Map of skill id (in db.skills) to level
 */
export function evaluate(db, context, values, rot, stance, levels) {
  const t = context.stances.indexOf(stance), S = Object.fromEntries(SUMS.map((k) => [k, 0]));
  const lv = (id) => Math.min(levels.get(id) ?? 0, db.skills[id].max);
  for (const [id] of levels) {
    const i = context.local.get(id), rows = i === undefined ? null : context.tables[id][t];
    if (!rows || !lv(id)) continue;
    if (context.need[i] !== -1 && (context.need[i] === -2 || lv(context.used[context.need[i]]) < 5)) continue;
    for (const [sum, v] of rows) S[SUMS[sum]] += v[Math.min(lv(id), v.length) - 1];
  }
  const weak = !context.elemental ? 0 : context.ctx.monster ? (context.ctx.monster.weak[context.ctx.ele] ?? 0) / 100 : 1;
  const noFill = S.noSpFill > 0, late = Math.min(1, context.shares.late + S.lateUp);

  // the fight: how many motion values land, and of what kind
  const gun = rot.gun[Math.min(3, S.recoil) * 4 + Math.min(3, S.reload)], fill = 1 + S.fill + S.fillLate * late;
  const c = rot.counter ?? { count: 0, seconds: 0, mv: 0, sp: 0, cat: Array(6).fill(0) };
  const free = FIGHT_SECONDS - c.count * c.seconds, spSeconds = context.ctx.specialSeconds ?? PACE.specialSeconds;
  const gauge = rot.main.gauge * gun;
  const specials = noFill ? 0 : (fill * (c.count * c.sp + gauge * free)) / (GAUGE + fill * gauge * spSeconds);
  const seconds = (free - specials * spSeconds) * gun;
  const spMv = specials * (rot.special.mv + S.spMv);
  const mv = c.count * c.mv + seconds * rot.main.rate + spMv;
  const chg = c.count * c.cat[1] + seconds * rot.main.cat[1] + specials * rot.special.cat[1];

  // attack and element
  const attack = (values.atk * (1 + S.atkBase) + S.atk + S.atkPerAff * Math.max(0, values.crit)) * (1 + S.atkAll);
  const pct = 1 + S.elePct + S.elePctSp * Math.min(1, specials * context.shares.perSpecial) + S.elePctChg * chg / mv;
  const base = context.elemental ? values.ele : 0;
  const element = base ? (base * pct + S.ele + S.eleHp * (100 + S.hp) + S.eleAtk * values.atk) * weak : 0;

  // critical hits, averaged over the skills that are only sometimes active
  const onWeak = context.shares.weakSpot;
  let plus = 0, minus = 0, fierce = 0, critEle = 0, affinity = 0;
  for (const w of [0, 1]) for (const l of [0, 1]) {
    const p = (w ? onWeak : 1 - onWeak) * (l ? late : 1 - late);
    const r = Math.min(1, values.crit / 100 + S.aff + w * S.affWeak + l * S.affLate);
    affinity += p * r;
    if (r >= 0) { plus += p * r * (0.25 + S.critDmg); critEle += p * r * (1.25 + S.critDmg) * S.critEle; }
    else if (S.ferocity) { minus += p * r * 0.25 * 0.7; fierce -= p * r * S.ferocity * 0.3; }
    else minus += p * r * 0.25;
  }

  // damage bonuses add up; those for one kind of move count for that share of the fight
  const mask = (S.bubble > 0) | (S.hellfire > 0) << 1 | (S.bleeding > 0) << 2 | (S.blood > 0) << 3, [re, co] = context.shares.blights;
  const bonus = S.dmg + S.dmgFull * (noFill ? 0.5 : 1) + S.resuscitate * re[mask] + S.coalescence * co[mask];
  const kinds = [S.dmgAir, S.dmgChg, S.dmgArt, S.dmgNormal, S.dmgSlicing, S.dmgRanged];
  const land = (values, cat, times) => values * (1 + bonus) + times * kinds.reduce((sum, b, i) => sum + b * cat[i], 0);
  const moves = {
    combo: land(seconds * rot.main.rate, rot.main.cat, seconds),
    counter: land(c.count * c.mv, c.cat, c.count),
    special: land(spMv, rot.special.cat, specials) + S.dmgSp * spMv,
  };
  const landed = moves.combo + moves.counter + moves.special, scale = landed * (1 + S.speed) / 100, both = (attack + element) * scale;
  // where the damage comes from; the parts add up to the whole, and so do the moves
  const parts = { attack: attack * scale, element: element * scale, critical: both * plus + base * weak * pct * critEle * scale, negative: both * minus, ferocity: both * fierce, reflection: attack * S.guardMv / 100 };
  const damage = Object.values(parts).reduce((a, b) => a + b, 0);
  for (const k of Object.keys(moves)) moves[k] *= (damage - parts.reflection) / landed;
  moves.reflection = parts.reflection;
  return { damage, parts, moves, attack, element, affinity, specials, mv, noFill };
}

/* ------------------------------------------------------------------ */
/* Packing for the engine                                              */
/* ------------------------------------------------------------------ */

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
  for (const v of values) out.push(v.atk, context.elemental ? v.ele : 0, v.crit);
  out.push(rots.length);
  for (const r of rots) {
    const c = r.counter ?? { count: 0, seconds: 0, mv: 0, sp: 0, cat: Array(6).fill(0) };
    out.push(context.stances.reduce((m, s, i) => m | (playable(r, s) ? 1 << i : 0), 0), r.main.rate, r.main.gauge, ...r.main.cat,
      c.count, c.seconds, c.mv, c.sp, ...c.cat, r.special.mv, ...r.special.cat, ...r.gun);
  }
  return Float64Array.from(out);
}

/** Reads the engine's answer back into database terms. */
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
