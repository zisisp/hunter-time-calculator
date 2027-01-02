const MODES = new Set(['normal', 'long', 'wide', 'element', 'impact', 'lv-0', 'lv-1', 'lv-2', 'lv-3']);
const STYLE_OF = { 'tetraseal-slash': 1, 'awakened-kinsect-attack-approach': 2, 'enhanced-insect-spiker': 2 };
const MOST_SPINS = 16;

const GUN_AMMO = { '001': 'normal', '002': 'pierce', '003': 'spread', '004': 'sticky', '005': 'slicing', '006': 'cluster', '007': 'wyvern', '001-06': 'status' };

export function listMoves(motions) {
  const out = {};
  for (const [type, rows] of Object.entries(motions)) {
    const list = [], seen = new Set();
    let style = 0, styles = 0, mode = null;
    const put = (name, hits, more = {}) => {
      const shown = hits.map(([mv, , , , n]) => [mv, n || 1]), key = JSON.stringify([name, style, more.kind, shown]);
      if (seen.has(key) || !shown.some(([mv]) => mv)) return;
      seen.add(key);
      list.push({ name, style: STYLE_OF[name] ?? style, ...more, hits: shown });
    };
    rows.forEach((row, i) => {
      if (!Array.isArray(row)) {
        if (typeof row.style === 'string' || /-style$/.test(row.section ?? '')) { style = ++styles; mode = null; } else if (row.section) mode = /-(element|impact)$/.exec(row.section)?.[1] ?? null;
        if (row.table) for (const n of [1, 3, MOST_SPINS]) { put('spinning-bludgeon', row.data.slice(0, n).map((x) => x[0]), { times: n }); put('spinning-finisher', [row.data[n - 1][1]], { times: n }); }
        return;
      }
      if (rows[i - 1]?.section === 'mr-beast-weapon-only') return;
      const option = rows[i - 1]?.type;
      let before = null, last = null;
      for (const m of row) {
        const name = MODES.has(m.name) && option ? option : m.name === 'no-name' ? last : m.name ?? option;
        if (!name) continue;
        if (name !== last) before = last;
        last = name;
        if (m.hits && name === 'charged-wide-sweep') m.hits.forEach((hit, k) => put(name, [hit], { kind: `charge-${k + 1}` }));
        else if (m.hits) put(name, m.hits, { ...(MODES.has(m.name) ? { kind: m.name } : mode ? { kind: mode } : {}), ...(before && !MODES.has(m.name) ? { after: before } : {}) });
      }
    });
    const names = new Map();
    for (const m of list) names.set(`${m.name}|${m.style}|${m.kind}`, (names.get(`${m.name}|${m.style}|${m.kind}`) ?? 0) + 1);
    for (const m of list) if (names.get(`${m.name}|${m.style}|${m.kind}`) < 2) delete m.after;
    out[type] = list;
  }
  return out;
}

const COUNTER = /^(perfect-evade.*|monster-attack|guard|insta-block|elemental-burst-counter|quickstep-evade)$/;
const SKIP = new Set(['etc', 'lance-boost', 'sword-boost', 'axe-boost', 'ready-stance', 'wyvern-blade-mode', 'spiral-power']);
const isSp = m => String(m.name ?? '').startsWith('sp-') || m.name === 'dragon-piercer';
const beats = (cmd, name) => (cmd && [].concat(cmd).includes('.') ? 2 : 1) + ({ 'charge-2': 1, 'charge-3': 2 }[name] ?? 0);

const LANCE_BOOST = 0.3;
const LANCE_TIMED = [
  [0, ['leaping-thrust', 'high-thrust-2', 'high-thrust-3'], 24828],
  [1, ['charged-wide-sweep', 'shield-tackle'], 24524],
  [1, ['high-thrust-1', 'high-thrust-2', 'high-thrust-3', 'shield-tackle'], 23371],
  [1, ['high-thrust-1', 'shield-tackle'], 21879],
  [1, ['shield-tackle', 'shield-charge-4', 'shield-charge-attack'], 20526],
  [1, ['shield-tackle', 'shield-charge-2', 'shield-charge-attack'], 19591],
];
const MORPHS = /^(axe-morph-sweep|axe-morph-slash|sword-morph-slash|elemental-roundslash|2nd-morph-slash-.*)$/;
const SHIELD_TYPES = new Set(['shield-sword', 'lance', 'gunlance']);
const BLUNT = 2, BLAST = 4;
const PARRIES = new Set(['spirit-iai-slash', 'iai-slash', 'sacred-slash-counter', 'water-strike', 'elemental-burst-counter']);
const DODGES = /^(perfect-evade.*|quickstep-evade)$/;
const traits = new WeakMap();

function markTraits(motions) {
  for (const [type, rows] of Object.entries(motions)) for (const row of rows) if (Array.isArray(row)) for (const m of row) for (const h of m.hits ?? []) traits.set(h, { shield: SHIELD_TYPES.has(type) && h[1] === BLUNT, morph: MORPHS.test(m.name) && h[1] !== BLAST });
}

function sum(hits, acc) {
  for (const hit of hits) {
    const [mv, kind, sp = 0, stun = 0, n, air, , , art, chg] = hit, { shield, morph } = traits.get(hit) ?? {};
    const k = n || 1, v = mv * k;
    if (mv) acc.first ??= [mv, art ? 1 : 0, kind];
    for (const [name, counts] of [['mv', true], ['shield', shield], ['morph', morph], ['air', air], ['art', art], ['chg', chg]]) if (counts) acc[`${name}:${kind}`] += v;
    acc.mv += v; acc.sp += sp * k; acc.stun += stun * k;
    if (kind !== BLAST) acc.hits += k;
    if (shield) acc.shield += v;
    if (morph) acc.morph += v;
    if (air) acc.air += v;
    if (art) { acc.art += v; if (air) acc.artAir += v; if (chg) acc.artChg += v; }
    if (chg) acc.chg += v;
  }
}
const BY_KIND = ['mv', 'shield', 'morph', 'air', 'art', 'chg'], KINDS = [1, 2, 3, 4];
const zero = () => ({ mv: 0, sp: 0, air: 0, art: 0, chg: 0, artAir: 0, artChg: 0, shield: 0, morph: 0, stun: 0, hits: 0, ...Object.fromEntries(BY_KIND.flatMap((name) => KINDS.map((kind) => [`${name}:${kind}`, 0]))) });
const splitByKind = (x) => {
  x.kinds = {};
  for (const name of BY_KIND) {
    const values = KINDS.map((kind) => Math.round(x[`${name}:${kind}`] * 10) / 10);
    KINDS.forEach((kind) => delete x[`${name}:${kind}`]);
    if (values.some(Boolean)) x.kinds[name] = values;
  }
};
const merge = (c, a, share = 1) => { for (const k of Object.keys(zero())) c[k] += a[k] * share; };
const mvOf = m => { const a = zero(); if (m.hits) sum(m.hits, a); return a.mv; };

export function buildCombos(motions) {
  const out = {};
  markTraits(motions);
  for (const [type, rows] of Object.entries(motions)) {
    if (type === 'bowgun' || type === 'bow') continue;
    const hits = {}, styled = {}, groups = {}, types = {}, styles = [];
    rows.forEach((r, i) => {
      if (!Array.isArray(r)) return;
      for (const m of r) if (m.name && m.hits && m.name !== 'no-name') { hits[m.name] ??= m.hits; if (m.style) styled[m.name] ??= m.hits; }
      const h = rows[i - 1];
      if (h && !Array.isArray(h)) { if (h.group && !groups[h.group]) groups[h.group] = r; if (h.type) types[h.type] ??= r; }
    });
    const list = [], sps = [];
    let style = 0, section = '', variant = null;
    rows.forEach((r, i) => {
      if (!Array.isArray(r)) {
        const st = typeof r.style === 'string' ? r.style : /-style$/.test(r.section ?? '') ? r.section : null;
        if (st) { styles.push(st); style = styles.length; section = st; variant = null; }
        else if (r.section) { section = r.section; variant = /-(element|impact)$/.exec(section)?.[1] ?? null; }
        return;
      }
      if (section === 'mr-beast-weapon-only' && !style) return;
      const def = rows[i - 1];
      if (def && !Array.isArray(def) && def.type) {
        if (/^sp-/.test(def.type)) for (const m of r) { const a = zero(); sum(m.hits, a); sps.push({ style: 0, v: m.name, steps: [def.type], n: 2, counter: false, ...a }); }
        return;
      }
      if (r.some(m => /^sp-/.test(m.name ?? ''))) r = r.filter(m => /^(sp|phial)-/.test(m.name ?? '') || m.type);
      const variants = /shelling|burst-fire|erupting-cannon/.test(JSON.stringify(r)) ? ['normal', 'long', 'wide'] : [variant];
      for (const v of variants) {
        const a = zero(); let n = 0, counter = false, sp = false; const steps = [];
        const add = m => {
          if (m.group || (type === 'gunlance' && groups[m.type])) { (groups[m.group ?? m.type] ?? []).forEach(add); return; }
          if (m.name === 'erupting-cannon' && counter || m.name === 'erupting-cannon-enhanced' && !counter) return;
          if (m.type) {
            const opts = types[m.type]; if (!opts) return;
            const pick = opts.find(o => o.name === v) ?? opts.filter(o => o.hits || hits[o.name]).sort((x, y) => mvOf({ hits: y.hits ?? hits[y.name] }) - mvOf({ hits: x.hits ?? hits[x.name] }))[0];
            if (!pick) return;
            sum(pick.hits ?? hits[pick.name], a); n += beats(m.cmd); steps.push(['normal', 'long', 'wide'].includes(pick.name) ? m.type : pick.name); return;
          }
          if (SKIP.has(m.name) || !m.name) return;
          if (m.name === 'any-attack') { if (hits['right-swing']) sum(hits['right-swing'], a); n++; steps.push(m.name); return; }
          if (COUNTER.test(m.name) || /^(lv-1|charge-up-to-2-levels)$/.test(m.note ?? '')) counter = true;
          if (isSp(m) || [].concat(m.cmd ?? []).includes('sp')) sp = true;
          const h = m.hits ?? (m.name === 'no-name' ? null : (m.style && styled[m.name]) || hits[m.name]);
          if (h) sum(h, a);
          if (m.name !== 'monster-attack' && !/^(phial-|explosion|implant|erupting-cannon)/.test(m.name)) n += beats(m.cmd, m.name);
          if (m.name !== 'no-name') steps.push(m.name);
        };
        r.forEach(add);
        if (steps.includes('wyrmstake-blast') && !steps.includes('explosion') && hits.explosion) { sum(hits.explosion, a); steps.push('explosion'); }
        if (!a.mv) continue;
        const c = { style, v, steps, n: Math.max(1, n), counter, ...a };
        if (sp) { if (!style) sps.push(c); } else {
          if (type === 'gunlance' && (a.art || steps.includes('wyrmstake-blast'))) { c.n += beats(['h', 'sd']); steps.push('reload'); }
          list.push(c);
        }
      }
    });
    const seen = new Set();
    out[type] = { styles, combos: list.filter(c => { const k = `${c.style}|${c.v}|${c.steps}`; return !seen.has(k) && seen.add(k); }), sp: sps };
  }

  const M = {}; for (const [t, rows] of Object.entries(motions)) { M[t] = {}; for (const r of rows) if (Array.isArray(r)) for (const m of r) if (m.hits && m.name) M[t][m.name] ??= m.hits; }
  const chain = (type, style, v, steps, n, counter = false) => {
    if (!steps.every(s => M[type]?.[s] || s === 'reload' || s === 'perfect-evade')) return;
    const a = zero(); steps.forEach(s => M[type][s] && sum(M[type][s], a));
    out[type].combos.push({ style, v, steps, n, counter, ...a });
  };
  const drop = (type, f) => { out[type].combos = out[type].combos.filter(c => !f(c)); };
  drop('charge-blade', c => c.style === 0 && c.steps.some(s => /discharge/.test(s)));
  drop('charge-blade', c => c.style === 0 && c.steps.length === 1);
  const load = ['sword-charged-double-slash', 'sword-charged-double-slash', 'reload', 'sword-morph-slash'];
  for (const v of ['element', 'impact']) {
    const ph = `phial-${v}`, disc = motions['charge-blade'].findIndex(r => r.section === `axe-mode-${v}`);
    const aed = motions['charge-blade'][disc + 1], saed = motions['charge-blade'][disc + 2];
    if (disc < 0) continue;
    for (const [row, n] of [[aed, 3], [saed, 2]]) {
      const a = zero(); load.forEach(s => M['charge-blade'][s] && sum(M['charge-blade'][s], a)); row.forEach(m => m.hits && sum(m.hits, a));
      out['charge-blade'].combos.push({ style: 0, v, steps: [...load, ...row.map(m => m.name).filter(s => s !== ph)], n: 6 + n, counter: false, last: row.find(m => m.name === ph)?.hits[0][0] ?? 0, ...a });
    }
  }
  for (const c of out['charge-blade'].combos) if (c.style === 1 && c.steps.some(x => /discharge/.test(x))) {
    const a = zero(); load.slice(0, 3).forEach(x => M['charge-blade'][x] && sum(M['charge-blade'][x], a));
    merge(c, a); c.first = a.first; c.n += 5; c.steps = [...load.slice(0, 3), ...c.steps];
  }
  { const extra = M['charge-blade']['axe-boost-additional-hit']?.[0], sw = ['axe-dash-slam', 'axe-rising-slash', 'axe-savage-axe-slash'];
    if (extra && sw.every(s => M['charge-blade'][s])) { const a = zero(); sw.forEach(s => { sum(M['charge-blade'][s], a); sum([extra], a); }); out['charge-blade'].combos.push({ style: 2, v: null, steps: [...sw, 'axe-boost-additional-hit'], n: 3, counter: false, ...a }); } }
  drop('switch-axe', c => c.style === 0 && c.steps.length === 1);
  chain('switch-axe', 0, null, ['axe-morph-sweep', 'sword-overhead-slash', 'sword-right-rising-slash', 'sword-left-rising-slash', 'sword-side-slash', 'sword-double-slash', 'sword-heavenward-flurry', 'sword-element-discharge'], 8);
  chain('switch-axe', 1, null, ['axe-heavy-slam', 'soaring-wyvern-blade'], 3);
  chain('dual-blades', 1, null, ['demon-flurry-1', 'demon-flurry-2', 'demon-flurry-3'], 3);
  chain('dual-blades', 2, null, ['demon-flight', 'aerial-demon-flurry', 'spiral-slash'], 4);
  for (const [style, finish] of [[0, 'true-charged-slash-charge-3'], [2, 'rage-slash-3']]) chain('great-sword', style, null, ['perfect-evade', 'strong-charged-slash-charge-3', finish], 5, true);
  drop('lance', c => c.style === 1);
  const sweep = M.lance?.['charged-wide-sweep'], charge = M.lance?.['shield-charge'];
  const held = { 'charged-wide-sweep': sweep?.slice(-1), 'shield-charge-2': charge && [[...charge[0].slice(0, 4), 2]], 'shield-charge-4': charge && [[...charge[0].slice(0, 4), 4]] };
  for (const h of [held['shield-charge-2'], held['shield-charge-4']]) if (h) traits.set(h[0], { shield: true });
  for (const [style, steps, damage] of LANCE_TIMED) {
    const hits = steps.map(s => held[s] ?? M.lance?.[s]);
    if (!hits.every(Boolean)) continue;
    const a = zero();
    hits.forEach(h => sum(h, a));
    out.lance.combos.push({ style, v: null, steps: steps.map(s => s.replace(/^(shield-charge)-\d$/, '$1')), n: steps.length, counter: false, pace: damage / LANCE_TIMED[0][2], ...(style ? { boost: LANCE_BOOST } : {}), ...a });
  }

  { const c = out['charge-blade'].combos.at(-1), renew = ['sword-charged-double-slash', 'sword-charged-double-slash', 'sword-condensed-spinning-slash'];
    if (c.style === 2 && c.steps.at(-1) === 'axe-boost-additional-hit' && renew.every(s => M['charge-blade'][s])) { const a = zero(); renew.forEach(s => sum(M['charge-blade'][s], a)); merge(c, a, 1 / 3); c.n += 6 / 3; } }
  if (M['dual-blades']['feral-demon-mode-start']) { const a = zero(); sum(M['dual-blades']['feral-demon-mode-start'], a); out['dual-blades'].sp.push({ style: 1, v: null, steps: ['feral-demon-mode-start'], n: 1, counter: false, ...a, sp: 0 }); }
  { const i = motions['hunting-horn'].findIndex(r => r.type === 'echo-sp'), l = i < 0 ? [] : motions['hunting-horn'][i + 1];
    const mv = Math.min(...(Array.isArray(l) ? l : []).filter(m => m.hits).map(mvOf)); if (Number.isFinite(mv)) for (const c of out['hunting-horn'].sp) { c.mv += 4 * mv; c[`mv:${BLUNT}`] += 4 * mv; } }
  for (const c of out['insect-glaive'].combos) if (c.steps.includes('awakened-kinsect-attack-approach')) { c.style = 2; c.counter = true; c.limited = true; }
  const seal = M['insect-glaive']?.['tetraseal-slash'];
  if (seal) {
    out['insect-glaive'].styles = ['kinsect-slash', 'awakened-kinsect-attack'];
    const a = zero(); sum(seal, a);
    for (const c of out['insect-glaive'].combos) if (c.steps.includes('tetraseal-slash')) { merge(c, a, -1); c.n--; c.steps = c.steps.filter((s) => s !== 'tetraseal-slash'); }
    out['insect-glaive'].combos.push(...out['insect-glaive'].combos.filter((c) => !c.style).map((c) => ({ ...c, style: 1 })));
    chain('insect-glaive', 1, null, ['strong-double-slash', 'strong-rising-slash-combo', 'strong-wide-sweep', 'strong-thrust', 'tetraseal-slash'], 5);
  }
  drop('hammer', c => c.steps[0] === 'big-bang');

  const spin = motions.hammer?.find(r => r.table)?.data;
  if (spin && out.hammer) for (const n of [1, 3, 16]) {
    const a = zero(); sum([[12, 2, 2, 1, 0, 0, 0, 0, 0, 1]], a);
    for (let i = 0; i < n; i++) sum([spin[i][0]], a);
    sum([spin[n - 1][1]], a); a.chg = a.mv; KINDS.forEach((kind) => { a[`chg:${kind}`] = a[`mv:${kind}`]; });
    out.hammer.combos.push({ style: 1, v: null, steps: ['startup', `spin ×${n}`, 'spinning-finisher'], n: n + 5, counter: false, ...a });
  }

  const bow = { styles: [], combos: [], sp: [] };
  for (const r of motions.bow) if (Array.isArray(r)) {
    const m = /^(pierce|rapid|spread)-shot-lv(\d)$/.exec(r[0].name);
    if (m) { const a = zero(); r.filter(x => x.hits).forEach(x => sum(x.hits, a)); bow.combos.push({ style: 0, v: `${m[1]}${m[2]}`, steps: [r[0].name, 'power-shot'], n: 2 + Math.max(0, m[2] - 2), counter: false, ...a }); }
    if (r[0].name === 'dragon-piercer') { const a = zero(); sum(r[0].hits, a); bow.sp.push({ style: 0, v: null, steps: ['dragon-piercer'], n: 2, counter: false, ...a }); }
  }
  out.bow = bow;

  const shells = Object.fromEntries(['shelling', 'charged-shelling', 'aerial-shelling', 'burst-fire', 'aerial-burst'].map(type => {
    const i = (motions.gunlance ?? []).findIndex(r => r.type === type);
    return [type, i < 0 ? [] : motions.gunlance[i + 1]];
  }));
  const shell = (step, v) => shells[step]?.find(x => x.name === v)?.hits[0];
  for (const v of ['normal', 'long', 'wide']) {
    const burst = shell('burst-fire', v), steps = ['rising-slash', 'overhead-smash', 'wide-sweep', 'fire-thrust', 'erupting-cannon'];
    if (!burst || !steps.every(s => M.gunlance[s])) continue;
    const a = zero(); steps.forEach((s, i) => { sum(M.gunlance[s], a); if (i === 1) sum([burst], a); });
    out.gunlance.combos.push({ style: 2, v, steps: [...steps.slice(0, 2), 'burst-fire', ...steps.slice(2), 'reload'], n: 7, counter: false, ...a });
  }
  const SLASHES = /^(lateral-thrust|rising-slash|overhead-smash|wide-sweep|fire-thrust|lunging-upthrust)$/;
  for (const c of out.gunlance?.combos ?? []) {
    if (c.style === 1 && c.steps.includes('ground-splitter')) c.shellBoost = 1.15;
    const load = c.steps.some(s => s.startsWith('erupting-cannon')) && shell('shelling', c.v);
    if (load) { c.thrustBoost = 1.2; c.extraShells = c.steps.filter(s => SLASHES.test(s)).length * load[0]; }
  }
  for (const c of out.gunlance?.combos ?? []) {
    const burst = c.steps.find(s => /burst$|burst-fire$/.test(s)), fired = c.steps.filter(s => /shelling$/.test(s));
    const held = shell('burst-fire', c.v)?.[4];
    c.last = (burst ? shell(burst, c.v) : held && fired.length >= held ? shell(fired.at(-1), c.v) : null)?.[0] ?? 0;
  }
  for (const c of Object.values(out).flatMap(t => t.combos)) {
    c.parry = c.counter && c.steps.some(s => PARRIES.has(s));
    c.dodge = c.counter && c.steps.some(s => DODGES.test(s) || s === 'sacred-sheathing-focus');
  }

  const ammo = {}, sp = {}, CAT = GUN_AMMO;
  for (const r of motions.bowgun) {
    const k = r[0].name.replace('ammo-', '').replace(/-(stick|hit)$/, ''), a = zero();
    r.forEach(m => sum(k === '002' || k === '007' ? m.hits.slice(0, 1) : m.hits, a));
    if (CAT[k]) ammo[CAT[k]] = a; else if (/^50/.test(k)) sp[k] = a;
  }
  out['light-gun'] = { styles: [], combos: [], ammo, sp: [{ style: 0, v: null, steps: ['ammo-501'], n: 1, ...sp['501'] }] };
  out['heavy-gun'] = { styles: [], combos: [], ammo, sp: [{ style: 0, v: '0', steps: ['ammo-503'], n: 1, ...sp['503'] }, { style: 0, v: '1', steps: ['ammo-504'], n: 1, ...sp['504'] }] };
  const all = new Set(Object.values(out).flatMap((t) => [...t.combos, ...t.sp, ...Object.values(t.ammo ?? {})]));
  all.forEach(splitByKind);
  return out;
}
