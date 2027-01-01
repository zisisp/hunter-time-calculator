const COUNTER = /^(perfect-evade.*|monster-attack|guard|insta-block|elemental-burst-counter|quickstep-evade)$/;
const SKIP = new Set(['etc', 'lance-boost', 'sword-boost', 'axe-boost', 'ready-stance', 'wyvern-blade-mode', 'spiral-power']);
const isSp = m => String(m.name ?? '').startsWith('sp-') || m.name === 'dragon-piercer';
const beats = (cmd, name) => (cmd && [].concat(cmd).includes('.') ? 2 : 1) + ({ 'charge-2': 1, 'charge-3': 2 }[name] ?? 0);

function sum(hits, acc) {
  for (const [mv, , sp = 0, , n, air, , , art, chg] of hits) {
    const k = n || 1, v = mv * k;
    acc.mv += v; acc.sp += sp * k;
    if (air) acc.air += v;
    if (art) { acc.art += v; if (air) acc.artAir += v; if (chg) acc.artChg += v; }
    if (chg) acc.chg += v;
  }
}
const zero = () => ({ mv: 0, sp: 0, air: 0, art: 0, chg: 0, artAir: 0, artChg: 0 });
const mvOf = m => { const a = zero(); if (m.hits) sum(m.hits, a); return a.mv; };

export function buildCombos(motions) {
  const out = {};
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
      const variants = /shelling|burst-fire/.test(JSON.stringify(r)) ? ['normal', 'long', 'wide'] : [variant];
      for (const v of variants) {
        const a = zero(); let n = 0, counter = false, sp = false; const steps = [];
        const add = m => {
          if (m.group) { (groups[m.group] ?? []).forEach(add); return; }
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
          if (m.name !== 'monster-attack' && !/^(phial-|explosion|implant)/.test(m.name)) n += beats(m.cmd, m.name);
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
    if (!steps.every(s => M[type]?.[s] || s === 'reload')) return;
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
      out['charge-blade'].combos.push({ style: 0, v, steps: [...load, ...row.map(m => m.name).filter(s => s !== ph)], n: 6 + n, counter: false, ...a });
    }
  }
  for (const c of out['charge-blade'].combos) if (c.style === 1 && c.steps.some(x => /discharge/.test(x))) {
    const a = zero(); load.slice(0, 3).forEach(x => M['charge-blade'][x] && sum(M['charge-blade'][x], a));
    for (const k in a) c[k] += a[k]; c.n += 5; c.steps = [...load.slice(0, 3), ...c.steps];
  }
  { const extra = M['charge-blade']['axe-boost-additional-hit']?.[0], sw = ['axe-dash-slam', 'axe-rising-slash', 'axe-savage-axe-slash'];
    if (extra && sw.every(s => M['charge-blade'][s])) { const a = zero(); sw.forEach(s => { sum(M['charge-blade'][s], a); sum([extra], a); }); out['charge-blade'].combos.push({ style: 2, v: null, steps: [...sw, 'axe-boost-additional-hit'], n: 3, counter: false, ...a }); } }
  drop('switch-axe', c => c.style === 0 && c.steps.length === 1);
  chain('switch-axe', 0, null, ['axe-morph-sweep', 'sword-overhead-slash', 'sword-right-rising-slash', 'sword-left-rising-slash', 'sword-side-slash', 'sword-double-slash', 'sword-heavenward-flurry', 'sword-element-discharge'], 8);
  chain('switch-axe', 1, null, ['axe-heavy-slam', 'soaring-wyvern-blade'], 3);
  chain('dual-blades', 1, null, ['demon-flurry-1', 'demon-flurry-2', 'demon-flurry-3'], 3);
  chain('dual-blades', 2, null, ['demon-flight', 'aerial-demon-flurry', 'spiral-slash'], 4);
  chain('lance', 1, null, ['shield-tackle', 'shield-charge', 'shield-charge-attack', 'charged-wide-sweep'], 6);
  for (const c of out.lance.combos) if (c.style === 1 && c.steps.length === 5) c.n = 7;

  { const c = out['charge-blade'].combos.at(-1), renew = ['sword-charged-double-slash', 'sword-charged-double-slash', 'sword-condensed-spinning-slash'];
    if (c.style === 2 && c.steps.at(-1) === 'axe-boost-additional-hit' && renew.every(s => M['charge-blade'][s])) { const a = zero(); renew.forEach(s => sum(M['charge-blade'][s], a)); for (const k in a) c[k] += a[k] / 3; c.n += 6 / 3; } }
  if (M['dual-blades']['feral-demon-mode-start']) { const a = zero(); sum(M['dual-blades']['feral-demon-mode-start'], a); out['dual-blades'].sp.push({ style: 1, v: null, steps: ['feral-demon-mode-start'], n: 1, counter: false, ...a, sp: 0 }); }
  { const i = motions['hunting-horn'].findIndex(r => r.type === 'echo-sp'), l = i < 0 ? [] : motions['hunting-horn'][i + 1];
    const mv = Math.min(...(Array.isArray(l) ? l : []).filter(m => m.hits).map(mvOf)); if (Number.isFinite(mv)) for (const c of out['hunting-horn'].sp) c.mv += 4 * mv; }
  for (const c of out['insect-glaive'].combos) if (c.steps.includes('awakened-kinsect-attack-approach')) { c.style = 2; c.counter = true; c.limited = true; }
  const seal = M['insect-glaive']?.['tetraseal-slash'];
  if (seal) {
    out['insect-glaive'].styles = ['kinsect-slash', 'awakened-kinsect-attack'];
    const a = zero(); sum(seal, a);
    for (const c of out['insect-glaive'].combos) if (c.steps.includes('tetraseal-slash')) { for (const k in a) c[k] -= a[k]; c.n--; c.steps = c.steps.filter((s) => s !== 'tetraseal-slash'); }
    out['insect-glaive'].combos.push(...out['insect-glaive'].combos.filter((c) => !c.style).map((c) => ({ ...c, style: 1 })));
    chain('insect-glaive', 1, null, ['strong-double-slash', 'strong-rising-slash-combo', 'strong-wide-sweep', 'strong-thrust', 'tetraseal-slash'], 5);
  }
  drop('hammer', c => c.steps[0] === 'big-bang');

  const spin = motions.hammer?.find(r => r.table)?.data;
  if (spin && out.hammer) for (const n of [1, 3, 16]) {
    const a = zero(); sum([[12, 2, 2, 1, 0, 0, 0, 0, 0, 1]], a);
    for (let i = 0; i < n; i++) sum([spin[i][0]], a);
    sum([spin[n - 1][1]], a); a.chg = a.mv;
    out.hammer.combos.push({ style: 1, v: null, steps: ['startup', `spin ×${n}`, 'spinning-finisher'], n: n + 5, counter: false, ...a });
  }

  const bow = { styles: [], combos: [], sp: [] };
  for (const r of motions.bow) if (Array.isArray(r)) {
    const m = /^(pierce|rapid|spread)-shot-lv(\d)$/.exec(r[0].name);
    if (m) { const a = zero(); r.filter(x => x.hits).forEach(x => sum(x.hits, a)); bow.combos.push({ style: 0, v: `${m[1]}${m[2]}`, steps: [r[0].name, 'power-shot'], n: 2 + Math.max(0, m[2] - 2), counter: false, ...a }); }
    if (r[0].name === 'dragon-piercer') { const a = zero(); sum(r[0].hits, a); bow.sp.push({ style: 0, v: null, steps: ['dragon-piercer'], n: 2, counter: false, ...a }); }
  }
  out.bow = bow;

  const ammo = {}, sp = {}, CAT = { '001': 'normal', '002': 'pierce', '003': 'spread', '004': 'sticky', '005': 'slicing', '006': 'cluster', '007': 'wyvern', '001-06': 'status' };
  for (const r of motions.bowgun) {
    const k = r[0].name.replace('ammo-', '').replace(/-(stick|hit)$/, ''), a = zero();
    r.forEach(m => sum(k === '002' || k === '007' ? m.hits.slice(0, 1) : m.hits, a));
    if (CAT[k]) ammo[CAT[k]] = a; else if (/^50/.test(k)) sp[k] = a;
  }
  out['light-gun'] = { styles: [], combos: [], ammo, sp: [{ style: 0, v: null, steps: ['ammo-501'], n: 1, ...sp['501'] }] };
  out['heavy-gun'] = { styles: [], combos: [], ammo, sp: [{ style: 0, v: '0', steps: ['ammo-503'], n: 1, ...sp['503'] }, { style: 0, v: '1', steps: ['ammo-504'], n: 1, ...sp['504'] }] };
  return out;
}
