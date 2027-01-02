export const PAGES = ['weapons', 'armor', 'skills', 'monsters'];
export const pageUrl = (page, lang = 'en') => `https://monsterhunternow.com/${lang}/${page}`;

const TYPES = { SWORD_SHIELD: 'shield-sword', LIGHT_BOWGUN: 'light-gun', HEAVY_BOWGUN: 'heavy-gun' };
const PARTS = { HEAD: 'helm', CHEST: 'mail', ARMS: 'gloves', TORSO: 'belt', WAIST: 'belt', LEGS: 'greaves' };
const STONES = { RED_FEYSTONE_1: 'fire', BLUE_FEYSTONE_1: 'water', YELLOW_FEYSTONE_1: 'thunder', SKY_FEYSTONE_1: 'ice', BLACK_FEYSTONE_1: 'black', WHITE_FEYSTONE_1: 'white' };
const RECOIL = { RECOIL_SMALL: 0, RECOIL_MEDIUM: 1, RECOIL_LARGE: 2, RECOIL_LARGE_2: 2, RECOIL_EXTRA_LARGE: 3, RECOIL_WYVERN: 4 };
const RELOAD = { RELOAD_SMALL: 0, RELOAD_MEDIUM: 1, RELOAD_LARGE: 2, RELOAD_LARGE_2: 2, RELOAD_EXTRA_LARGE: 3 };
const DAMAGE = ['fire', 'water', 'thunder', 'ice', 'dragon'];
const AMMO = { NORMAL: ['normal', 'sleep', 'poison', 'paralysis'], PIERCING: ['pierce'], SLICING: ['slicing'], SPREAD: ['spread'], STICKY: ['sticky'], CLUSTER: ['cluster'], WYVERN: ['wyvern'] };
const LEAST = { weapons: 700, armor: 340, skills: 130, driftstones: 6, monsters: 60 };

const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const typeOf = (category) => TYPES[category] ?? category.toLowerCase().replaceAll('_', '-');
const unescape = (s) => s.replace(/&(?:quot|apos|lt|gt|amp|#(\d+)|#x([0-9a-f]+));/gi, (m, d, x) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : { '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' }[m.toLowerCase()]));
const values = (x) => (Array.isArray(x) ? x : Object.values(x ?? {}));

export function readPage(html, page) {
  const found = [...html.matchAll(/<root-island\b[^>]*?\sprops="([^"]*)"/g)].map((m) => m[1]).sort((a, b) => b.length - a.length);
  for (const text of found) {
    let data;
    try { data = JSON.parse(unescape(text)); } catch { continue; }
    if (!data?.[page] || !data.guideTranslations) continue;
    const need = page === 'skills' ? ['skills', 'driftstones'] : [page];
    for (const k of need) if (values(data[k]).length < LEAST[k]) throw new Error(`the official ${page} page lists only ${values(data[k]).length} ${k}`);
    return data;
  }
  throw new Error(`the official ${page} page has no data block with "${page}"; its layout has changed`);
}

const weaponName = (weapon, words) => words[weapon.grades.at(-1).name]?.replace(/\s*[\d０-９]+$/, '');

export function japaneseNames(english, japanese) {
  const out = {};
  const japaneseWeapons = new Map(values(japanese.weapons?.weapons).map((x) => [x.id, x]));
  for (const x of values(english.weapons?.weapons)) {
    const name = weaponName(x, english.weapons.guideTranslations), ja = japaneseWeapons.has(x.id) && weaponName(japaneseWeapons.get(x.id), japanese.weapons.guideTranslations);
    if (name && ja && ja !== name) out[name] = ja;
  }
  for (const page of ['skills', 'monsters']) for (const [k, name] of Object.entries(english[page].guideTranslations)) {
    const ja = japanese[page]?.guideTranslations?.[k];
    if (/^(SKILL_NAME|MONSTER_NAME)/.test(k) && typeof ja === 'string' && ja && ja !== name) out[name] = ja;
  }
  return out;
}

function describe(skill, words) {
  return skill.levels.map((l) => String(words[l.description] ?? '').replace(/<[^>]+>/g, '')
    .replace(/\{(effect|condition)_amount_(\d+)\}/g, (m, kind, n) => l[`${kind}Amount`]?.[n - 1] ?? m));
}

function unlocks(id, grades, idOf) {
  const out = new Map();
  for (const g of grades) for (const { kind, level } of g.skills) {
    const s = idOf(kind, id);
    if (!out.has(s)) out.set(s, { s, at: [], lv: [] });
    const e = out.get(s);
    if (level > (e.lv.at(-1) ?? 0)) { e.at.push(g.grade); e.lv.push(level); }
  }
  return [...out.values()];
}
const sameSkills = (a, b) => { const f = (l) => JSON.stringify(l.filter((k) => !k.sc).map((k) => [k.s, k.at, k.lv]).sort((x, y) => x[0] - y[0])); return f(a) === f(b); };

export function overlay(db, pages, modelled = new Set(), keyOfKind = {}) {
  const corrected = [], notes = [], words = Object.assign({}, ...PAGES.map((p) => pages[p].guideTranslations));
  const tell = (what, text) => corrected.push(`${what}: ${text}`);

  const index = new Map(db.skills.map((s, i) => [plain(s.name), i])), byKey = new Map(db.skills.map((s, i) => [s.key, i])), ids = {};
  for (const s of values(pages.skills.skills)) {
    const name = words[s.name], desc = describe(s, words);
    if (!name || !s.levels.length || s.levels.length !== s.maxLevel) throw new Error(`the official site's skill ${s.kind} has no name or levels`);
    let i = byKey.get(keyOfKind[s.kind]) ?? index.get(plain(name));
    if (i === undefined) {
      i = db.skills.push({ key: s.kind, name, max: s.maxLevel, desc, ...(modelled.has(s.kind) ? {} : { unmodelled: true }) }) - 1;
      index.set(plain(name), i);
      tell('new skill', name);
    } else if (db.skills[i].max !== s.maxLevel) {
      tell('skill', `${name}, levels ${db.skills[i].max} -> ${s.maxLevel}`);
      Object.assign(db.skills[i], { max: s.maxLevel, desc });
    }
    db.skills[i].kind = s.kind;
    db.skills[i].game = s.levels.map((l) => [...(l.conditionAmount ?? []), ...(l.effectAmount ?? [])]);
    ids[s.kind] = i;
  }
  const idOf = (kind, where) => { if (!(kind in ids)) throw new Error(`${where} has the skill ${kind}, which the official skill page does not list`); return ids[kind]; };

  const names = new Map();
  for (const m of values(pages.monsters.monsters)) {
    const name = Object.entries(words).find(([k, v]) => plain(v) === plain(m.id) && !/^(?:SKILL|WEAPON|ARMOR)_/.test(k))?.[1];
    const known = db.monsters.find((x) => plain(x.name) === plain(m.id));
    names.set(plain(m.id), known?.name ?? name ?? m.id);
    const weak = m.weakness.filter((e) => DAMAGE.includes(e));
    if (!known) {
      db.monsters.push({ key: plain(m.id), name: names.get(plain(m.id)), weak: Object.fromEntries(weak.map((e) => [e, 100])), roar: null, parts: [] });
      tell('new monster', `${names.get(plain(m.id))}, without hit zones`);
    } else if (weak.length && !weak.some((e) => known.weak[e])) notes.push(`${known.name} is weak to ${weak.join(', ')} on the official site, but not on mhn.quest`);
  }

  const sets = new Map(db.sets.map((s) => [plain(s.name), s]));
  const setOf = (x) => {
    const n = plain(x.series.replace('SERIES_', '')), name = n.startsWith('boneweapon') ? 'bone' : n;
    if (!sets.has(name)) {
      if (!names.has(name)) throw new Error(`${x.id} belongs to ${x.series}, which is not a known set or monster`);
      sets.set(name, { key: name, name: names.get(name), unlock: x.grades[0].grade });
      db.sets.push(sets.get(name));
      tell('new set', names.get(name));
    }
    return sets.get(name);
  };

  const all = new Map(db.weapons.map((w) => [`${w.set} ${w.type}`, w])), official = values(pages.weapons.weapons);
  const types = new Set(db.types.map((t) => t.key)), votes = new Map(), special = new Map(), noBonus = new Set();
  const pairs = official.map((x) => {
    const type = typeOf(x.category);
    if (!types.has(type)) throw new Error(`${x.id} is of an unknown weapon type, ${x.category}`);
    if (!x.grades?.length || x.grades.some((g) => !(g.grade >= 1 && g.grade <= 10) || g.levels.length !== 5 || g.levels.some((l) => !(l.attack > 0)))) throw new Error(`${x.id} has missing grades, levels or attack`);
    const set = setOf(x), w = all.get(`${set.key} ${type}`);
    if (w && x.bowgunSpec) {
      x.bowgunSpec.ammo.forEach((a, i) => {
        const mine = w.ammo?.[i];
        if (!mine || !AMMO[a.type.type]?.includes(mine.cat)) return;
        if (!votes.has(a.type.id)) votes.set(a.type.id, new Map());
        const count = votes.get(a.type.id), key = JSON.stringify([mine.name, mine.cat]);
        count.set(key, (count.get(key) ?? 0) + 1);
      });
      if (type === 'heavy-gun') special.set(x.grades.at(-1).specialSkill?.kind, w.v);
    }
    return [x, type, set, w];
  });
  const ammoOf = (x) => x.bowgunSpec.ammo.map((a) => {
    const like = [...(votes.get(a.type.id) ?? [])].sort((p, q) => q[1] - p[1])[0], rec = RECOIL[a.recoil], rel = RELOAD[a.reload];
    if (!like || rec === undefined || rel === undefined || !(+a.capacity > 0)) throw new Error(`${x.id} has ammo this script does not know: ${a.type.type} ${a.type.element}, ${a.recoil}, ${a.reload}`);
    const [name, cat] = JSON.parse(like[0]);
    return { name, cat, n: +a.capacity, rec, rel };
  });
  for (const [x, type, set, known] of pairs) {
    const ele = x.element === 'NO_ELEMENT' ? null : x.element.toLowerCase(), id = `${set.name} ${type}`;
    const w = known ?? { set: set.key, type, ele, atk: Array(50).fill(0), skills: [] };
    const wrong = new Set(), name = weaponName(x, words);
    if (name) w.name = name;
    if (known && w.ele !== ele) { wrong.add('element'); w.ele = ele; }
    if (!ele) delete w.eleVal; else w.eleVal ??= Array(50).fill(0);
    if (!w.aff && x.grades.some((g) => g.levels.some((l) => l.critical))) w.aff = Array(50).fill(0);
    const noElement = ele && x.grades.some((g) => g.levels.some((l) => !(l.elementAttack > 0)));
    if (x.grades.some((g) => g.levels.some((l) => !Number.isFinite(l.critical)))) throw new Error(`${x.id} has levels without an affinity`);
    for (const g of x.grades) g.levels.forEach((l, i) => {
      const n = (g.grade - 1) * 5 + i, put = (key, value, what) => { if (w[key] && w[key][n] !== value) { wrong.add(what); w[key][n] = value; } };
      put('atk', l.attack, 'attack'); if (!noElement) put('eleVal', l.elementAttack, 'element value'); put('aff', l.critical, 'affinity');
    });
    if (!noElement) delete w.partial; else if (w.eleVal.every((n) => !n)) w.partial = true;
    const v = x.chargeBladeSpec ? (x.chargeBladeSpec.phialType === 'PHIAL_IMPACT' ? 'impact' : 'element') : x.gunlanceSpec ? plain(x.gunlanceSpec.shellingType.replace('SHELLING_', '')) : w.v;
    if (v !== w.v) { wrong.add('phial or shelling'); w.v = v; }

    const bound = w.skills.filter((k) => k.sc), free = unlocks(x.id, x.grades, idOf).filter((k) => !bound.some((b) => b.s === k.s));
    if (x.customizationSpec?.customizable) for (const k of free) if (!w.skills.some((m) => m.s === k.s) && db.skills[k.s].kind.endsWith('_SECRET')) k.sc = 10;
    if (!sameSkills(w.skills, free) || free.some((k) => k.sc)) { wrong.add('skills'); w.skills = [...free, ...bound]; }
    if (x.customizationSpec?.customizable && !w.sc) { w.sc = 'unknown'; noBonus.add(set.name); }

    if (!known) {
      if (x.bowSpec) w.arrow = x.bowSpec.arrows.map((a) => a.replace('ARROW_', '').replace('_0', '').toLowerCase());
      if (x.bowgunSpec) w.ammo = ammoOf(x);
      if (type === 'heavy-gun') w.v = special.get(x.grades.at(-1).specialSkill?.kind);
      if (type === 'heavy-gun' && w.v === undefined) throw new Error(`${x.id} has a special this script does not know: ${x.grades.at(-1).specialSkill?.kind}`);
      db.weapons.push(w);
      tell('new weapon', id);
    } else if (x.bowgunSpec && JSON.stringify(w.ammo) !== JSON.stringify(ammoOf(x))) { wrong.add('ammo'); w.ammo = ammoOf(x); }
    if (known && wrong.size) tell('weapon', `${id} (${[...wrong].join(', ')})`);
  }
  for (const w of db.weapons) if (w.sc && !db.sc[w.sc]?.[5]) { w.sc = 'unknown'; noBonus.add(db.sets.find((x) => x.key === w.set).name); }
  if (noBonus.size) {
    db.sc.unknown = { 5: ['styles'] };
    notes.push(`Style Customization bonuses not published on mhn.quest yet: ${[...noBonus].join(', ')}`);
  }

  for (const x of values(pages.armor.armor)) {
    const part = PARTS[x.category];
    if (!part || !x.grades?.length) throw new Error(`${x.id} is an unknown kind of armor, or has no grades`);
    const set = setOf(x), known = db.armor[part].find((p) => p.set === set.key), slots = [], wrong = [];
    for (const g of x.grades) while (slots.length < g.driftsmeltSlots) slots.push(g.grade);
    const skills = unlocks(x.id, x.grades, idOf);
    if (!known) { db.armor[part].push({ set: set.key, slots, skills }); tell('new armor', `${set.name} ${part}`); continue; }
    if (String(known.slots) !== String(slots)) { wrong.push('slots'); known.slots = slots; }
    if (!sameSkills(known.skills, skills)) { wrong.push('skills'); known.skills = skills; }
    if (wrong.length) tell('armor', `${set.name} ${part} (${wrong.join(', ')})`);
  }

  const stones = Object.entries(STONES).map(([id, key]) => {
    const list = pages.skills.driftstones[id]?.skills;
    if (!list?.length) throw new Error(`the official site does not list what ${id} gives`);
    const rarest = Math.min(...list.map((s) => s.weight));
    return { key, skills: list.map((s) => idOf(s.skillKind, id)), rare: list.filter((s) => s.weight === rarest).map((s) => idOf(s.skillKind, id)) };
  });
  const general = stones[0].skills.filter((s) => stones.every((x) => x.skills.includes(s)));
  const sameSet = (a, b) => String([...a].sort()) === String([...b].sort());
  for (const { key, skills, rare } of [...stones, { key: 'general', skills: general, rare: [] }]) {
    const stone = db.driftstones.find((x) => x.key === key), own = key === 'general' ? skills : skills.filter((s) => !general.includes(s));
    if (!stone) throw new Error(`the database has no driftstone "${key}"`);
    if (!sameSet(stone.skills, own)) { stone.skills = own; stone.rare = rare.filter((s) => own.includes(s)); tell('driftstone', stone.name); }
  }
  return { corrected, notes };
}

const COUNTS = {
  'monsters with hit zones': (d) => d.monsters.filter((m) => m.parts.length).length,
  'monsters with attack strength': (d) => d.monsters.filter((m) => m.power).length,
  'monsters that roar': (d) => d.monsters.filter((m) => m.roar).length,
  'monsters with a weakness': (d) => d.monsters.filter((m) => Object.keys(m.weak).length).length,
  'weapons with Style Customization bonuses': (d) => d.weapons.filter((w) => d.sc[w.sc]?.[1]).length,
  'weapons with skills': (d) => d.weapons.filter((w) => w.skills.length).length,
  'weapons with element values': (d) => d.weapons.filter((w) => w.eleVal?.some((n) => n > 0)).length,
  'armor with skills': (d) => Object.values(d.armor).flat().filter((p) => p.skills.length).length,
  'armor with driftstone slots': (d) => Object.values(d.armor).flat().filter((p) => p.slots.length).length,
  'skills with their share of the hunt': (d) => Object.keys(d.uptime).length,
  'combos': (d) => Object.values(d.combos).flatMap((c) => [...c.combos, ...c.sp]).length,
};

export const lost = (before, after) => Object.entries(COUNTS).map(([what, count]) => [what, count(before), count(after)])
  .filter(([, a, b]) => b < a * 0.95).map(([what, a, b]) => `${what} fell from ${a} to ${b}`);

export function massChanges(before, after, share = 0.3) {
  const out = [], name = (x) => `${x.set} ${x.type ?? x.part}`;
  const armor = (d) => Object.entries(d.armor).flatMap(([part, list]) => list.map((p) => ({ ...p, part })));
  const named = (d, list) => { const byId = d.skills.map((s) => s.key); return list.map((k) => [byId[k.s], k.at, k.lv, k.sc]).sort((a, b) => (a[0] < b[0] ? -1 : 1)); };
  for (const [what, list, read] of [
    ['weapons changed their values', (d) => d.weapons, (w) => [w.atk, w.eleVal, w.aff]],
    ['weapons changed their skills or customization', (d) => d.weapons, (w, d) => [named(d, w.skills), w.sc]],
    ['armor pieces changed their skills or slots', armor, (p, d) => [named(d, p.skills), p.slots]],
  ]) {
    const old = new Map(list(before).map((x) => [name(x), x])), both = list(after).filter((x) => old.has(name(x)));
    const moved = both.filter((x) => JSON.stringify(read(x, after)) !== JSON.stringify(read(old.get(name(x)), before)));
    if (moved.length > both.length * share) out.push(`${moved.length} of ${both.length} ${what} at once, such as ${moved.slice(0, 5).map(name).join(', ')}`);
  }
  const old = new Map(before.weapons.map((w) => [name(w), w]));
  const halved = after.weapons.filter((w) => ['atk', 'eleVal'].some((k) => w[k]?.some((n, i) => n < (old.get(name(w))?.[k]?.[i] ?? 0) / 2)));
  if (halved.length) out.push(`${halved.length} weapons lost more than half of their attack or element, such as ${halved.slice(0, 5).map(name).join(', ')}`);
  return out;
}
