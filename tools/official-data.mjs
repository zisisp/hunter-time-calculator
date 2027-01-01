// Lays the numbers of the official site (monsterhunternow.com) over a database made from mhn.quest.
// The official pages carry every weapon, armor piece, skill, driftstone and monster as JSON in the `props` of their main element.
// They do not have event gear, motion values, hit zones, the share of a hunt a skill is active, or Style Customization bonuses:
// those stay as mhn.quest gives them. Nothing here touches the network or the disk.

export const PAGES = ['weapons', 'armor', 'skills', 'monsters'];
export const pageUrl = (page, lang = 'en') => `https://monsterhunternow.com/${lang}/${page}`;

const TYPES = { SWORD_SHIELD: 'shield-sword', LIGHT_BOWGUN: 'light-gun', HEAVY_BOWGUN: 'heavy-gun' };
const PARTS = { HEAD: 'helm', CHEST: 'mail', ARMS: 'gloves', TORSO: 'belt', WAIST: 'belt', LEGS: 'greaves' };
const STONES = { RED_FEYSTONE_1: 'fire', BLUE_FEYSTONE_1: 'water', YELLOW_FEYSTONE_1: 'thunder', SKY_FEYSTONE_1: 'ice', BLACK_FEYSTONE_1: 'black', WHITE_FEYSTONE_1: 'white' };
const RECOIL = { RECOIL_SMALL: 0, RECOIL_MEDIUM: 1, RECOIL_LARGE: 2, RECOIL_LARGE_2: 2, RECOIL_EXTRA_LARGE: 3, RECOIL_WYVERN: 4 };
const RELOAD = { RELOAD_SMALL: 0, RELOAD_MEDIUM: 1, RELOAD_LARGE: 2, RELOAD_LARGE_2: 2, RELOAD_EXTRA_LARGE: 3 };
const DAMAGE = ['fire', 'water', 'thunder', 'ice', 'dragon'];
const LEAST = { weapons: 700, armor: 340, skills: 130, driftstones: 6, monsters: 60 };

const plain = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');
const typeOf = (category) => TYPES[category] ?? category.toLowerCase().replaceAll('_', '-');
const unescape = (s) => s.replace(/&(?:quot|apos|lt|gt|amp|#(\d+)|#x([0-9a-f]+));/gi, (m, d, x) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : { '&quot;': '"', '&apos;': "'", '&lt;': '<', '&gt;': '>', '&amp;': '&' }[m.toLowerCase()]));
const values = (x) => (Array.isArray(x) ? x : Object.values(x ?? {}));

/** The data of one page: the largest block of JSON that has the list the page is named after. */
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

/** {name key: [English, Japanese]} pairs for names that mhn.quest does not have yet. */
export function japaneseNames(english, japanese) {
  const out = {};
  for (const page of ['skills', 'monsters']) for (const [k, name] of Object.entries(english[page].guideTranslations)) {
    const ja = japanese[page]?.guideTranslations?.[k];
    if (/^(SKILL_NAME|MONSTER_NAME)/.test(k) && typeof ja === 'string' && ja && ja !== name) out[name] = ja;
  }
  return out;
}

/** The text of each level of a skill, with its numbers filled in. */
function describe(skill, words) {
  return skill.levels.map((l) => String(words[l.description] ?? '').replace(/<[^>]+>/g, '')
    .replace(/\{(effect|condition)_amount_(\d+)\}/g, (m, kind, n) => l[`${kind}Amount`]?.[n - 1] ?? m));
}

/** [{grade, skills: [{kind, level}]}] as the lists of grades and levels the database uses. */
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

/**
 * Changes `db` in place.
 * @param pages {weapons, armor, skills, monsters} from readPage
 * @param modelled skill keys that have an entry in data/effects.json
 * @returns {corrected: lines on what differed from mhn.quest, notes: lines on what neither site has}
 */
export function overlay(db, pages, modelled = new Set()) {
  const corrected = [], notes = [], words = Object.assign({}, ...PAGES.map((p) => pages[p].guideTranslations));
  const tell = (what, text) => corrected.push(`${what}: ${text}`);

  // skills: the same English name is the same skill
  const index = new Map(db.skills.map((s, i) => [plain(s.name), i])), ids = {};
  for (const s of values(pages.skills.skills)) {
    const name = words[s.name], desc = describe(s, words);
    if (!name || !s.levels.length || s.levels.length !== s.maxLevel) throw new Error(`the official site's skill ${s.kind} has no name or levels`);
    let i = index.get(plain(name));
    if (i === undefined) {
      i = db.skills.push({ key: s.kind, name, max: s.maxLevel, desc, ...(modelled.has(s.kind) ? {} : { unmodelled: true }) }) - 1;
      index.set(plain(name), i);
      tell('new skill', name);
    } else if (db.skills[i].max !== s.maxLevel) { // otherwise the text of mhn.quest stays: it often says more
      tell('skill', `${name}, levels ${db.skills[i].max} -> ${s.maxLevel}`);
      Object.assign(db.skills[i], { max: s.maxLevel, desc });
    }
    db.skills[i].game = s.levels.map((l) => [...(l.conditionAmount ?? []), ...(l.effectAmount ?? [])]); // the game's own numbers, level by level
    ids[s.kind] = i;
  }
  const idOf = (kind, where) => { if (!(kind in ids)) throw new Error(`${where} has the skill ${kind}, which the official skill page does not list`); return ids[kind]; };

  // monsters
  const names = new Map();
  for (const m of values(pages.monsters.monsters)) {
    const name = Object.entries(words).find(([k, v]) => plain(v) === plain(m.id) && !/^(?:SKILL|WEAPON|ARMOR)_/.test(k))?.[1];
    const known = db.monsters.find((x) => plain(x.name) === plain(m.id));
    names.set(plain(m.id), known?.name ?? name ?? m.id);
    const weak = m.weakness.filter((e) => DAMAGE.includes(e));
    if (!known) {
      db.monsters.push({ key: plain(m.id), name: names.get(plain(m.id)), weak: Object.fromEntries(weak.map((e) => [e, 100])), roar: false, parts: [] });
      tell('new monster', `${names.get(plain(m.id))}, without hit zones`);
    } else if (weak.length && !weak.some((e) => known.weak[e])) notes.push(`${known.name} is weak to ${weak.join(', ')} on the official site, but not on mhn.quest`);
  }

  // sets: weapons and armor made from the same materials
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

  // weapons
  const all = new Map(db.weapons.map((w) => [`${w.set} ${w.type}`, w])), official = values(pages.weapons.weapons);
  const types = new Set(db.types.map((t) => t.key)), ammo = new Map(), special = new Map(), noBonus = new Set();
  const pairs = official.map((x) => {
    const type = typeOf(x.category);
    if (!types.has(type)) throw new Error(`${x.id} is of an unknown weapon type, ${x.category}`);
    if (!x.grades?.length || x.grades.some((g) => !(g.grade >= 1 && g.grade <= 10) || g.levels.length !== 5 || g.levels.some((l) => !(l.attack > 0)))) throw new Error(`${x.id} has missing grades, levels or attack`);
    const set = setOf(x), w = all.get(`${set.key} ${type}`);
    if (w && x.bowgunSpec) { // what the ammo and specials of known guns are called teaches the names for new ones
      x.bowgunSpec.ammo.forEach((a, i) => { if (w.ammo?.[i]) ammo.set(a.type.id, w.ammo[i]); });
      if (type === 'heavy-gun') special.set(x.grades.at(-1).specialSkill?.kind, w.v);
    }
    return [x, type, set, w];
  });
  for (const [x, type, set, known] of pairs) {
    const ele = x.element === 'NO_ELEMENT' ? null : x.element.toLowerCase(), id = `${set.name} ${type}`;
    const w = known ?? { set: set.key, type, ele, atk: Array(50).fill(0), skills: [] };
    const wrong = new Set();
    if (known && w.ele !== ele) { wrong.add('element'); w.ele = ele; }
    if (!ele) delete w.eleVal; else w.eleVal ??= Array(50).fill(0);
    if (!w.aff && x.grades.some((g) => g.levels.some((l) => l.critical))) w.aff = Array(50).fill(0);
    for (const g of x.grades) g.levels.forEach((l, i) => {
      const n = (g.grade - 1) * 5 + i, put = (key, value, what) => { if (w[key] && w[key][n] !== value) { wrong.add(what); w[key][n] = value; } };
      put('atk', l.attack, 'attack'); put('eleVal', l.elementAttack, 'element value'); put('aff', l.critical, 'affinity');
    });
    delete w.partial;
    const v = x.chargeBladeSpec ? (x.chargeBladeSpec.phialType === 'PHIAL_IMPACT' ? 'impact' : 'element') : x.gunlanceSpec ? plain(x.gunlanceSpec.shellingType.replace('SHELLING_', '')) : w.v;
    if (v !== w.v) { wrong.add('phial or shelling'); w.v = v; }

    // skills that need Style Customization are in the official list too, but only mhn.quest says what they need
    const bound = w.skills.filter((k) => k.sc), free = unlocks(x.id, x.grades, idOf).filter((k) => !bound.some((b) => b.s === k.s));
    if (!sameSkills(w.skills, free)) { wrong.add('skills'); w.skills = [...free, ...bound]; }
    // the official site says that a weapon can be customized, but not what that adds
    if (x.customizationSpec?.customizable && !w.sc) { w.sc = 'unknown'; noBonus.add(set.name); }

    if (!known) {
      if (x.bowSpec) w.arrow = x.bowSpec.arrows.map((a) => a.replace('ARROW_', '').replace('_0', '').toLowerCase());
      if (x.bowgunSpec) w.ammo = x.bowgunSpec.ammo.map((a) => {
        const like = ammo.get(a.type.id), rec = RECOIL[a.recoil], rel = RELOAD[a.reload];
        if (!like || rec === undefined || rel === undefined || !(+a.capacity > 0)) throw new Error(`${x.id} has ammo this script does not know: ${a.type.type} ${a.type.element}, ${a.recoil}, ${a.reload}`);
        return { name: like.name, cat: like.cat, n: +a.capacity, rec, rel };
      });
      if (type === 'heavy-gun') w.v = special.get(x.grades.at(-1).specialSkill?.kind) ?? '0';
      db.weapons.push(w);
      tell('new weapon', id);
    } else if (wrong.size) tell('weapon', `${id} (${[...wrong].join(', ')})`);
  }
  if (noBonus.size) {
    db.sc.unknown = { 5: ['styles'] };
    notes.push(`Style Customization bonuses not published on mhn.quest yet: ${[...noBonus].join(', ')}`);
  }

  // armor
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

  // driftstones: what all six colors can give is listed once, under "general"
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
