// Run with: node --test tools/game-data.test.mjs
// The nightly game data update: the official site's numbers, the news, and what needs a look. No network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { overlay, readPage, japaneseNames } from './official-data.mjs';
import { announcements, missingFrom, readAnnouncement } from './game-news.mjs';
import { fingerprint, skillsToReview } from './check-game-data.mjs';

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
  assert.deepEqual(db.monsters[1], { key: 'newmonster', name: 'New Monster', weak: { fire: 100 }, roar: false, parts: [] });
  const gun = db.weapons.at(-1);
  assert.deepEqual([gun.set, gun.sc, gun.ammo], ['newmonster', 'unknown', [{ name: 'Water Ammo', cat: 'normal', n: 6, rec: 0, rel: 1 }]]);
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
  assert.deepEqual(skillsToReview({ skills: [{ key: 'z', name: 'Gatherer', max: 1, desc: ['More herbs'] }] }, effects, {}), []);
});
