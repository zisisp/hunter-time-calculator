// Prints what the database knows about one weapon type. The weapon experts in .claude/agents read this
// instead of carrying numbers of their own, so they stay right after the database is updated.
// Usage: node tools/weapon-facts.mjs <type> [name of a weapon set]     (no type: lists the types)
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const read = f => JSON.parse(fs.readFileSync(new URL(`../data/${f}`, import.meta.url), 'utf8'));
const MAX = 49; // index of grade 10 level 5
const pct = x => `${Math.round(x * 1000) / 10}%`;

/** Share of the fight a skill is up on this weapon, 0-100, or null when the source gives none. */
export function uptimeOf(db, key, type) {
  const u = db.uptime[key];
  return u ? u[type] ?? u.weight ?? null : null;
}

// Effects that follow what the hunter actually does, so they are weighed by the moves and not by the listed uptime.
const SHARE = { dmgAir: 'air', dmgChg: 'chg', elePctChg: 'chg', dmgArt: 'art' };
const BY_MOVES = new Set([...Object.keys(SHARE), 'dmgSp', 'dmgAmmo']);

/** Splits the modelled damage skills into those that can do something on this weapon type and those that cannot. */
export function skillsFor(db, effects, type) {
  const works = [], idle = [], c = db.combos[type];
  const carried = new Set(db.weapons.filter(w => w.type === type).flatMap(w => (w.ammo ?? []).map(a => a.cat)));
  const moves = [...c.combos, ...c.sp, ...Object.entries(c.ammo ?? {}).filter(([k]) => carried.has(k)).map(([, a]) => a)];
  for (const s of db.skills) {
    const all = effects.skills[s.key];
    if (!all) continue;
    const own = all.filter(e => !e.types || e.types.includes(type)), set = own.find(e => e.uptime?.[type] !== undefined)?.uptime[type];
    const up = set !== undefined ? set * 100 : uptimeOf(db, all.find(e => e.uptimeOf)?.uptimeOf ?? s.key, type) ?? own.find(e => e.preset !== undefined)?.preset ?? null; // effects.json can overrule the site, or fill a gap
    const fx = own.filter(e => {
      if (SHARE[e.k]) return moves.some(m => m[SHARE[e.k]] > 0);
      if (e.k === 'dmgSp') return true;
      if (e.k === 'dmgAmmo') return e.ammo === 'ranged' ? carried.size > 0 : carried.has(e.ammo);
      return up !== 0 || e.k === 'statusDmg'; // these two take their uptime from the combination of blights
    });
    const when = fx.every(e => BY_MOVES.has(e.k)) ? 'counts on the matching moves only' : fx.some(e => e.k === 'statusDmg') ? 'uptime depends on the self-inflicted blights' : up == null ? 'no uptime listed' : `${up}%`;
    (fx.length ? works : idle).push({ name: s.name, up, fx, when, why: !own.length ? 'other weapon types only' : own.every(e => BY_MOVES.has(e.k)) ? 'no matching moves or ammo' : 'uptime 0' });
  }
  return { works, idle };
}

export function facts(db, effects, type) {
  const t = db.types.find(x => x.key === type), c = db.combos[type], out = [];
  const setName = k => db.sets.find(s => s.key === k)?.name ?? k, skillName = k => db.skills.find(s => s.key === k)?.name ?? k;
  const weapons = db.weapons.filter(w => w.type === type), say = (...l) => out.push(...l);
  const tally = l => Object.entries(l.reduce((o, k) => ({ ...o, [k]: (o[k] ?? 0) + 1 }), {})).map(([k, n]) => `${k} ${n}`).join(', ');

  say(`# ${t.name} (${type}) - database of ${db.updated}`, '', `${weapons.length} weapons by element or status: ${tally(weapons.map(w => w.ele ?? 'none'))}`);
  if (weapons.some(w => w.v != null)) say(`Variant (phial, shelling or special): ${tally(weapons.map(w => w.v ?? 'unknown'))}`);
  say(`Styles: ${t.styles.length ? t.styles.map((s, i) => `${i + 1} = ${s}`).join(', ') : 'none in the database'}${t.styles.length && !t.stylesListed ? ' (moves are listed, but mhn.quest lists no style unlock for this type)' : ''}`);
  const flagged = k => weapons.filter(w => w[k]).map(w => setName(w.set)).join(', ');
  if (flagged('partial')) say(`Element values not published yet: ${flagged('partial')}`);
  if (flagged('suspect')) say(`Values that look like typos at the source: ${flagged('suspect')}`);

  const row = w => `- ${setName(w.set)}: attack ${w.atk[MAX]}${w.ele ? `, ${w.ele} ${w.partial ? 'not published' : w.eleVal?.[MAX] ?? '-'}` : ''}${w.aff ? `, affinity ${w.aff[MAX]}%` : ''}${w.v != null ? `, ${w.v}` : ''}; ${w.skills.map(s => `${db.skills[s.s].name} ${Math.max(...s.lv)}`).join(', ') || 'no skill'}`;
  say('', '## Highest attack at grade 10 level 5, before Style Customization', ...[...weapons].sort((a, b) => b.atk[MAX] - a.atk[MAX]).slice(0, 5).map(row));
  say('', '## Highest element per element, same upgrade');
  for (const e of db.elements) {
    const best = weapons.filter(w => w.ele === e && !w.partial).sort((a, b) => b.eleVal[MAX] - a.eleVal[MAX])[0];
    if (best) say(row(best));
  }

  const move = x => {
    const share = ['air', 'chg', 'art'].filter(k => x[k]).map((k, i) => `${{ air: 'aerial', chg: 'charged', art: 'artillery' }[k]} ${pct(x[k] / x.mv)}`);
    return `- [style ${x.style}${x.v != null ? `, ${x.v}` : ''}${x.counter ? ', counter' : ''}] ${x.names.join(' > ')}: MV ${x.mv}, beats ${x.n}, MV/beat ${(x.mv / x.n).toFixed(1)}, gauge ${x.sp}${share.length ? `, ${share.join(', ')}` : ''}`;
  };
  if (c.combos.length) say('', '## Combos, best MV per beat first (a beat is a button press, NOT a time)', ...[...c.combos].sort((a, b) => a.style - b.style || b.mv / b.n - a.mv / a.n).map(move));
  if (c.ammo) {
    say('', '## Ammo, per shot', ...Object.entries(c.ammo).map(([k, a]) => `- ${k}: MV ${a.mv}, gauge ${a.sp}${a.art ? `, artillery ${pct(a.art / a.mv)}` : ''}`));
    say(`Frames at 60 fps, first value is step 0: recoil ${db.frames.recoil.join('/')}, reload ${db.frames.reload.join('/')}`, 'A magazine takes reload + shots x recoil frames.', `Weapons carrying each ammo: ${tally(weapons.flatMap(w => [...new Set((w.ammo ?? []).map(a => a.cat))]))}`);
  }
  if (weapons.some(w => w.arrow)) say('', `## Arrows\nWeapons by arrow at the highest charge level: ${tally(weapons.map(w => w.arrow?.at(-1) ?? 'unknown'))}`);
  say('', '## Specials', ...c.sp.map(move));

  const { works, idle } = skillsFor(db, effects, type);
  const fx = e => `${effects.kinds[e.k] ?? e.k}${e.e ? ` (${e.e})` : ''}${e.ammo ? ` (${e.ammo})` : ''} ${e.v.join('/')}${e.need ? `, needs ${skillName(e.need)} 5` : ''}${e.hp ? `, health: ${e.hp.join(' or ')}` : ''}${e.play ? `, only when you ${e.play}` : ''}${e.roar ? ', needs a roar' : ''}${e.perfectEvade ? ', needs a perfect evade' : ''}${e.noPerfectEvade ? ', rules out perfect evades' : ''}${e.gaugeFull ? ', needs a full special gauge' : ''}${e.late ? ', once activated' : ''}${e.note ? `, ${e.note}` : ''}${e.group ? ', group hunts only' : ''}${e.ailment ? `, needs ${e.ailment}` : ''}`;
  say('', '## Damage skills with an effect here: uptime, then value per level', ...works.map(s => `- ${s.name}: ${s.when}; ${s.fx.map(fx).join('; ')}`));
  say('', '## Damage skills with no effect here', ...['uptime 0', 'no matching moves or ammo', 'other weapon types only'].map(w => `- ${w}: ${idle.filter(s => s.why === w).map(s => s.name).join(', ') || 'none'}`));
  const about = db.skills.filter(s => s.unmodelled && s.desc.some(x => x.toLowerCase().includes(t.name.toLowerCase())));
  if (about.length) say('', '## Skills that name this weapon but are not in the damage model', ...about.map(s => `- ${s.name}: ${s.desc.at(-1)}`));
  return out.join('\n');
}

/** Every weapon of this type whose set name contains the text, with its values per grade. */
export function weaponDetail(db, type, text) {
  const hit = db.weapons.filter(w => w.type === type && (db.sets.find(s => s.key === w.set)?.name ?? w.set).toLowerCase().includes(text.toLowerCase()));
  return hit.map(w => {
    const at5 = v => [...Array(10)].map((_, g) => v[g * 5 + 4]).join('/');
    return [`## ${db.sets.find(s => s.key === w.set)?.name ?? w.set}, ${w.ele ?? 'no element'}${w.v != null ? `, ${w.v}` : ''}`,
      `Attack at level 5 of grades 1-10: ${at5(w.atk)}`, ...(w.eleVal ? [`Element: ${w.partial ? 'not published yet' : at5(w.eleVal)}`] : []), ...(w.aff ? [`Affinity %: ${at5(w.aff)}`] : []),
      `Skills: ${w.skills.map(s => `${db.skills[s.s].name} ${s.lv.map((l, i) => `${l} from grade ${s.at[i]}`).join(', ')}`).join('; ') || 'none'}`,
      ...(w.arrow ? [`Arrows by charge level: ${w.arrow.join(', ')}`] : []), ...(w.ammo ? w.ammo.map(a => `Ammo: ${a.name}, magazine ${a.n}, recoil step ${a.rec}, reload step ${a.rel}`) : []),
      ...(w.suspect ? ['A value of this weapon looks like a typo at the source.'] : [])].join('\n');
  }).join('\n\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const db = read('mhn.json'), effects = read('effects.json'), [type, ...name] = process.argv.slice(2);
  if (!db.types.some(t => t.key === type)) {
    console.log(`${type ? `Unknown weapon type "${type}". ` : ''}Types: ${db.types.map(t => t.key).join(', ')}`);
    process.exitCode = type ? 1 : 0;
  } else if (name.length) console.log(weaponDetail(db, type, name.join(' ')) || `No ${type} matches "${name.join(' ')}".`);
  else console.log(facts(db, effects, type));
}
