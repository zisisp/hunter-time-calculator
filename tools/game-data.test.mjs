import test from 'node:test';
import assert from 'node:assert/strict';
import { overlay, readPage, japaneseNames, lost, massChanges } from './official-data.mjs';
import { announcements, missingFrom, missingFromEvent, posts, readAnnouncement, readEventPost } from './game-news.mjs';
import { addEventWeapons, bonusTable } from './event-weapons.mjs';
import { fingerprint, gaps, skillsToReview } from './check-game-data.mjs';

const ALL = ['RED', 'BLUE', 'YELLOW', 'SKY', 'BLACK', 'WHITE'], KEYS = ['fire', 'water', 'thunder', 'ice', 'black', 'white'];
const levels = (a, e, c = 0) => [1, 2, 3, 4, 5].map((level) => ({ level, attack: a + level, elementAttack: e && e + level, critical: c }));
const grade = (g, skills = [], more = {}) => ({ grade: g, skills, levels: levels(g * 100, g * 10), ...more });
const makeDb = () => ({
  types: [{ key: 'lance' }, { key: 'light-gun' }], sc: { 1: {} },
  skills: [{ key: '攻擊', name: 'Attack Boost', max: 2, desc: ['Attack 50', 'Attack 100'] }, { key: '集中', name: 'Focus', max: 5, desc: ['old'] }],
  sets: [{ key: 'daim', name: 'Daimyo Hermitaur', unlock: 9 }],
  monsters: [{ key: 'daim', name: 'Daimyo Hermitaur', weak: { thunder: 100 }, parts: [{}] }],
  weapons: [
    { set: 'daim', type: 'lance', ele: 'water', atk: Array(50).fill(0), eleVal: Array(50).fill(0), partial: true, skills: [{ s: 0, at: [9], lv: [1] }, { s: 1, at: [9], lv: [1], sc: 10 }] },
    { set: 'daim', type: 'light-gun', ele: 'water', atk: Array(50).fill(1), eleVal: Array(50).fill(1), skills: [], ammo: [{ name: 'Water Ammo', cat: 'normal', n: 6, rec: 0, rel: 1 }] },
    { set: 'event', type: 'lance', ele: null, atk: Array(50).fill(7), skills: [] }],
  armor: { helm: [{ set: 'daim', slots: [9, 9], skills: [] }], mail: [], gloves: [], belt: [], greaves: [] },
  driftstones: [...KEYS.map((key) => ({ key, name: key, skills: [0], rare: [0] })), { key: 'general', name: 'Any', skills: [], rare: [] }],
});
const makePages = () => {
  const gun = { bowgunSpec: { ammo: [{ type: { id: 701, type: 'NORMAL', element: 'WATER' }, capacity: '6', recoil: 'RECOIL_SMALL', reload: 'RELOAD_MEDIUM' }] } };
  const weapon = (id, series, category, more = {}) => ({ id, series, category, element: 'WATER', grades: [grade(9, [{ kind: 'ATTACK', level: 1 }, { kind: 'FOCUS', level: 1 }]), grade(10, [{ kind: 'ATTACK', level: 2 }, { kind: 'FOCUS', level: 1 }])], ...more });
  const skill = (kind, name, amounts) => ({ kind, name: `N_${kind}`, maxLevel: amounts.length, levels: amounts.map((n) => ({ description: `D_${kind}`, conditionAmount: [], effectAmount: [n] })) });
  return {
    weapons: { guideTranslations: {}, weapons: { a: weapon('DAIM_LANCE', 'SERIES_DAIMYOHERMITAUR', 'LANCE'), b: weapon('DAIM_GUN', 'SERIES_DAIMYOHERMITAUR', 'LIGHT_BOWGUN', gun), c: weapon('NEW_GUN', 'SERIES_NEWMONSTER', 'LIGHT_BOWGUN', { ...gun, customizationSpec: { customizable: true } }) } },
    armor: { guideTranslations: {}, armor: { a: { id: 'DAIM_HEAD', series: 'SERIES_DAIMYOHERMITAUR', category: 'HEAD', grades: [{ grade: 9, driftsmeltSlots: 1, skills: [] }, { grade: 10, driftsmeltSlots: 2, skills: [{ kind: 'NEW', level: 1 }] }] } } },
    skills: { guideTranslations: { N_ATTACK: 'Attack Boost', N_FOCUS: 'Focus', N_NEW: 'Brand New', D_NEW: 'Damage <b>{effect_amount_1}</b>%', D_ATTACK: 'x', D_FOCUS: 'y' }, skills: { a: skill('ATTACK', '', [50, 100]), b: skill('FOCUS', '', [10, 20, 30]), c: skill('NEW', '', [7]) },
      driftstones: Object.fromEntries(ALL.map((c, i) => [`${c}_FEYSTONE_1`, { skills: [{ skillKind: 'ATTACK', weight: 30 }, ...(i ? [] : [{ skillKind: 'FOCUS', weight: 10 }])] }])) },
    monsters: { guideTranslations: { NEW_TITLE: 'New Monster' }, monsters: [{ id: 'daimyohermitaur', weakness: ['thunder'] }, { id: 'newmonster', weakness: ['fire', 'poison'] }] },
  };
};

test('weapons get the name they have in the game, without its level, also in Japanese', () => {
  const db = makeDb(), pages = makePages(), ja = makePages();
  for (const [p, name] of [[pages, 'Crab Lance+ 5'], [ja, 'カニランス改５']]) {
    p.weapons.weapons.a.grades.at(-1).name = 'WEAPON_NAME_9';
    p.weapons.guideTranslations.WEAPON_NAME_9 = name;
  }
  overlay(db, pages);
  assert.equal(db.weapons[0].name, 'Crab Lance+');
  assert.ok(!('name' in db.weapons[2]));
  assert.equal(japaneseNames(pages, ja)['Crab Lance+'], 'カニランス改');
});

test('the official numbers replace missing and old ones, and what only mhn.quest has stays', () => {
  const db = makeDb(), { corrected, notes } = overlay(db, makePages());
  const [lance, , event] = db.weapons;
  assert.deepEqual([lance.atk[40], lance.atk[49], lance.eleVal[49]], [901, 1005, 105]);
  assert.ok(!('partial' in lance));
  assert.deepEqual(lance.skills, [{ s: 0, at: [9, 10], lv: [1, 2] }, { s: 1, at: [9], lv: [1], sc: 10 }], 'the condition of a Style Customization skill is kept');
  assert.equal(event.atk[0], 7);
  assert.deepEqual(db.armor.helm[0], { set: 'daim', slots: [9, 10], skills: [{ s: 2, at: [10], lv: [1] }] });
  assert.equal(db.skills[1].max, 3);
  assert.deepEqual(db.skills[1].game, [[10], [20], [30]]);
  assert.deepEqual([db.skills[2].name, db.skills[2].desc, db.skills[2].unmodelled], ['Brand New', ['Damage 7%'], true]);
  assert.ok(corrected.some((l) => /new weapon: New Monster light-gun/.test(l)));
  assert.match(notes.join(), /Style Customization bonuses .*New Monster/);
  assert.deepEqual(db.driftstones.map((d) => d.skills), [[1], [], [], [], [], [], [0]], 'what every color gives is listed once');
});

test('a new monster and its gun can be added without mhn.quest', () => {
  const db = makeDb(); overlay(db, makePages());
  assert.deepEqual(db.monsters[1], { key: 'newmonster', name: 'New Monster', weak: { fire: 100 }, roar: null, parts: [] });
  const gun = db.weapons.at(-1);
  assert.deepEqual([gun.set, gun.sc, gun.ammo], ['newmonster', 'unknown', [{ name: 'Water Ammo', cat: 'normal', n: 6, rec: 0, rel: 1 }]]);
});

test('a weapon whose customization has an empty table counts as one with unknown bonuses', () => {
  const db = makeDb(), event = db.weapons[2];
  db.sets.push({ key: 'event', name: 'Some Event' });
  event.sc = 22;
  db.sc[22] = {};
  assert.match(overlay(db, makePages()).notes.join(), /bonuses .*Some Event/);
  assert.equal(event.sc, 'unknown');
  assert.ok(gaps(db).includes('Some Event: Style Customization bonuses'));
});

test('a second run changes nothing', () => {
  const db = makeDb(); overlay(db, makePages());
  const before = JSON.stringify(db), { corrected } = overlay(db, makePages());
  assert.equal(JSON.stringify(db), before);
  assert.deepEqual(corrected, []);
});

test('anything the official pages say that is not understood stops the update', () => {
  const broken = (change, message) => { const p = makePages(); change(p); assert.throws(() => overlay(makeDb(), p), message); };
  broken((p) => { p.weapons.weapons.a.category = 'WHIP'; }, /unknown weapon type/);
  broken((p) => { p.weapons.weapons.a.grades[0].levels[2].attack = 0; }, /missing grades, levels or attack/);
  broken((p) => { p.weapons.weapons.a.grades[0].skills[0].kind = 'MYSTERY'; }, /skill MYSTERY/);
  broken((p) => { p.weapons.weapons.c.series = 'SERIES_NOBODY'; }, /not a known set/);
  broken((p) => { p.weapons.weapons.c.bowgunSpec = { ammo: [{ type: { id: 9, type: 'BEAM' }, capacity: '3', recoil: 'RECOIL_SMALL', reload: 'RELOAD_SMALL' }] }; }, /ammo this script does not know/);
  broken((p) => { delete p.skills.driftstones.RED_FEYSTONE_1; }, /RED_FEYSTONE_1/);
});

test('a page is read from its data block, and a changed or short one is refused', () => {
  const list = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [i, { id: `m${i}` }]));
  const html = (o) => `<p>x</p><root-island uid="1" props="${JSON.stringify(o).replaceAll('&', '&amp;').replaceAll('"', '&quot;')}"></root-island>`;
  assert.equal(readPage(html({ monsters: list, guideTranslations: { a: 'Q & A' } }), 'monsters').guideTranslations.a, 'Q & A');
  assert.throws(() => readPage(html({ monsters: { a: {} }, guideTranslations: {} }), 'monsters'), /lists only 1 monsters/);
  assert.throws(() => readPage('<html></html>', 'monsters'), /layout has changed/);
  const names = japaneseNames({ skills: { guideTranslations: { SKILL_NAME_1: 'Focus', ALL: 'All' } }, monsters: { guideTranslations: {} } }, { skills: { guideTranslations: { SKILL_NAME_1: '集中', ALL: 'すべて' } } });
  assert.deepEqual(names, { Focus: '集中' });
});

const card = (name) => `<div class="_monsterName_17_86 _x">${name}</div>`, skillCard = (name) => `<p class="_skillName_1_38">${name}</p>`;
const post = (date = '<h1>Update Date & Time</h1>\n</div><div><p>Thursday, December 17th, 2026, at 12:00 a.m. (UTC)</p>') => `${date}${card('Violet Mizutsune')}${card('Violet Mizutsune')}${skillCard('Hunter&#39;s Unity')}`;

test('the news tell what a season brings', () => {
  assert.deepEqual(announcements('<a href="/en/news/season9announce"></a><a href="/en/news/season12announce"></a><a href="/en/news/season12-1"></a>'), ['season12announce', 'season9announce']);
  const news = readAnnouncement(post());
  assert.deepEqual(news, { monsters: ['Violet Mizutsune'], skills: ["Hunter's Unity"], from: Date.UTC(2026, 11, 17) });
  const day = (n) => Date.UTC(2026, 11, n), db = { monsters: [{ name: 'Rathian' }], skills: [{ name: 'Hunter’s Unity' }] };
  assert.deepEqual(missingFrom(db, news, day(18)), [], 'the sources get a few days');
  assert.deepEqual(missingFrom(db, news, day(21)), ['Violet Mizutsune']);
  assert.throws(() => readAnnouncement('<p>nothing</p>'), /no monster cards/);
  assert.throws(() => readAnnouncement(post('')), /when the season starts/);
});

test('a skill is looked at again when its numbers change, not when its words do', () => {
  const skill = { key: 'k', name: 'Focus', max: 2, desc: ['a', 'b'], game: [[10], [20]] }, db = { skills: [skill] };
  const effects = { skills: { k: [{ k: 'speed', v: [0.1, 0.2] }] } }, reviewed = { k: fingerprint(skill) };
  assert.deepEqual(skillsToReview(db, effects, reviewed), []);
  assert.deepEqual(skillsToReview({ skills: [{ ...skill, desc: ['c', 'd'] }] }, effects, reviewed), []);
  assert.deepEqual(skillsToReview({ skills: [{ ...skill, game: [[10], [25]] }] }, effects, reviewed), ['Focus (its numbers changed)']);
  assert.equal(skillsToReview({ skills: [{ ...skill, max: 3, game: [[10], [20], [30]] }] }, effects, reviewed).length, 2);
  assert.deepEqual(skillsToReview(db, effects, {}), ['Focus (new)']);
  assert.deepEqual(skillsToReview({ skills: [{ key: 'z', name: 'Gatherer', max: 1, desc: ['More herbs'] }] }, { skills: {} }, {}), ['Gatherer (new)']);
  assert.match(skillsToReview({ skills: [] }, effects, {}).join(), /no skill has this key/);
});

test('a skill keeps its key when the official site renames it', () => {
  const db = makeDb(), pages = makePages();
  pages.skills.guideTranslations.N_ATTACK = 'Attack Up';
  overlay(db, pages, new Set(), { ATTACK: '攻擊' });
  assert.deepEqual(db.skills.map((s) => s.key), ['攻擊', '集中', 'NEW']);
});

test('ammo is named by the majority of known guns, and a new kind of special stops the update', () => {
  const db = makeDb(), pages = makePages();
  db.weapons[1].ammo = [{ name: 'Slicing Ammo 1', cat: 'slicing', n: 6, rec: 3, rel: 1 }];
  db.sets.push({ key: 'x', name: 'X' });
  db.weapons.push({ set: 'x', type: 'light-gun', ele: 'water', atk: Array(50).fill(1), eleVal: Array(50).fill(1), skills: [], ammo: [{ name: 'Water Ammo', cat: 'normal', n: 6, rec: 0, rel: 1 }] });
  pages.weapons.weapons.x = { ...pages.weapons.weapons.b, id: 'X_GUN', series: 'SERIES_X' };
  overlay(db, pages);
  assert.deepEqual(db.weapons[1].ammo, [{ name: 'Water Ammo', cat: 'normal', n: 6, rec: 0, rel: 1 }]);
  db.types.push({ key: 'heavy-gun' });
  pages.weapons.weapons.y = { ...pages.weapons.weapons.b, id: 'Y_GUN', category: 'HEAVY_BOWGUN' };
  assert.throws(() => overlay(db, pages), /special this script does not know/);
});

test('element values that are not out yet stay marked as missing', () => {
  const db = makeDb(), pages = makePages();
  for (const g of pages.weapons.weapons.a.grades) for (const l of g.levels) l.elementAttack = 0;
  overlay(db, pages);
  assert.equal(db.weapons[0].partial, true);
  assert.ok(gaps(db).includes('Daimyo Hermitaur: element values'));
  assert.ok(gaps(db).includes('New Monster: Style Customization bonuses'));
  assert.ok(gaps(db).includes('New Monster: hit zones'));
});

test('an advanced skill on a weapon that can be customized needs level 10', () => {
  const db = makeDb(), pages = makePages(), skill = { kind: 'FOCUS_SECRET', level: 1 };
  pages.skills.guideTranslations.N_FOCUS_SECRET = 'Advanced Focus';
  pages.skills.skills.d = { kind: 'FOCUS_SECRET', name: 'N_FOCUS_SECRET', maxLevel: 1, levels: [{ description: '', effectAmount: [1] }] };
  pages.weapons.weapons.c.grades.forEach((g) => g.skills.push(skill));
  overlay(db, pages);
  assert.equal(db.weapons.at(-1).skills.find((k) => db.skills[k.s].kind === 'FOCUS_SECRET').sc, 10);
});

test('a part that goes missing or a mass change is noticed', () => {
  const db = { ...makeDb(), uptime: { a: 1 }, combos: { lance: { combos: [1], sp: [1] } } }, change = (f) => { const next = structuredClone(db); f(next); return next; };
  assert.deepEqual(lost(db, db), []);
  assert.deepEqual(massChanges(db, db), []);
  assert.match(lost(db, change((d) => { d.monsters[0].parts = []; })).join(), /hit zones fell from 1 to 0/);
  assert.match(lost(db, change((d) => { d.weapons[0].skills = []; })).join(), /weapons with skills/);
  assert.match(massChanges(db, change((d) => { d.weapons.forEach((w) => { w.atk[49] += 1; }); })).join(), /3 of 3 weapons changed their values/);
  assert.match(massChanges(db, change((d) => { d.armor.helm[0].slots = [9]; })).join(), /armor pieces/);
  assert.match(massChanges(db, change((d) => { d.weapons[2].atk[49] = 0; })).join(), /lost more than half/);
  assert.deepEqual(massChanges(db, change((d) => { d.skills.reverse(); d.weapons[0].skills.forEach((k) => { k.s = 1 - k.s; }); })), []);
});

const eventPost = (style) => `<p>${style}</p><p>■ Star Lance</p><ul><li>Weapon type: Lance</li><li>Element: Ice</li><li>Equipment skills: Focus Lv2, Team Spirit (New Year) Lv1</li></ul><p>■ Hat</p><ul><li>Layered equipment slot: head</li></ul>`;
const eventDb = (weapon) => ({
  sets: [{ key: 'star', name: 'Star', event: true }, { key: 'daim', name: 'Daimyo Hermitaur' }], skills: [{ name: 'Focus' }, { name: 'Team Spirit (New Year 2026)' }],
  weapons: [{ set: 'daim', type: 'lance', ele: 'ice', sc: 1, skills: [{ s: 0, lv: [5] }, { s: 1, lv: [1] }] }, ...(weapon ? [{ set: 'star', type: 'lance', ele: 'ice', ...weapon }] : [])],
});

test('an event post is compared with our event weapons', () => {
  const post = readEventPost(eventPost('This event-exclusive weapon can be style customized, as weapons now support style customization.')), both = [{ s: 0, lv: [1, 2] }, { s: 1, lv: [1] }];
  assert.deepEqual(post.weapons, [{ name: 'Star Lance', type: 'lance', ele: 'ice', skills: [{ name: 'Focus', lv: 2 }, { name: 'Team Spirit (New Year)', lv: 1 }] }]);
  assert.deepEqual(missingFromEvent(eventDb(), post), ['Star Lance: the weapon itself']);
  assert.deepEqual(missingFromEvent(eventDb({ skills: both }), post), ['Star Lance: Style Customization']);
  assert.deepEqual(missingFromEvent(eventDb({ skills: both, sc: 'unknown' }), post), ['Star Lance: Style Customization']);
  assert.deepEqual(missingFromEvent(eventDb({ skills: both.slice(0, 1), sc: 6 }), post), ['Star Lance: the skill Team Spirit (New Year)']);
  assert.deepEqual(missingFromEvent(eventDb({ skills: both, sc: 6 }), post), []);
  assert.deepEqual(missingFromEvent(eventDb({ skills: both }), readEventPost(eventPost('Hunters,'))), []);
});

test('the list of news gives each post with its dates', () => {
  const card = (slug, event) => `<div class="_horizontalCard_1"><eve-date-format timestamp="1000"></eve-date-format><a href="/en/news/${slug}" class="_newsTitleWrap_1"><div class="_newsTitle_1 x">A &amp; B</div></a>${event ? `<div class="_eventDate_1"><eve-date-format timestamp="${event}"></eve-date-format></div>` : ''}</div>`;
  assert.deepEqual(posts(`<main>${card('one', 2000)}${card('two')}</main>`), [{ slug: 'one', title: 'A & B', published: 1000, from: 2000 }, { slug: 'two', title: 'A & B', published: 1000, from: 1000 }]);
});

test('our own values for an event weapon are used only while mhn.quest has none', () => {
  const extra = { set: 'star', type: 'lance', name: 'Star Lance', each: [['ele', 1], ['atk', 2], ['ele', 3], ['atk', 4]], choice: [['atk', 100]], skills: [{ name: 'Focus', at: 3, lv: 1 }] };
  const db = { ...eventDb({ skills: [] }), sc: { 6: {} } };
  assert.deepEqual(addEventWeapons(db, [extra]), []);
  assert.deepEqual([db.weapons[1].sc, db.weapons[1].skills], ['star-lance', [{ s: 0, at: [3], lv: [1] }]]);
  assert.deepEqual([5, 10, 19].map((l) => bonusTable(extra)[l]), [['styles'], [['atk', 100]], ['atk', 4]]);
  const again = structuredClone(db);
  addEventWeapons(again, [extra]);
  assert.deepEqual(again, db);
  db.weapons[1].sc = 6;
  assert.match(addEventWeapons(db, [extra]).join(), /mhn.quest now has/);
  assert.equal(db.weapons[1].sc, 6);
});
