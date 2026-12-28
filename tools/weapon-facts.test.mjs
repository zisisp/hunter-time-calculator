// Run with: node --test tools/weapon-facts.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { facts, skillsFor, uptimeOf, weaponDetail } from './weapon-facts.mjs';

const at = p => new URL(`../${p}`, import.meta.url);
const db = JSON.parse(readFileSync(at('data/mhn.json'), 'utf8')), effects = JSON.parse(readFileSync(at('data/effects.json'), 'utf8'));
const names = l => l.map(s => s.name);

test('every weapon type gets a complete report', () => {
  for (const t of db.types) {
    const text = facts(db, effects, t.key);
    assert.doesNotMatch(text, /undefined|NaN|\[object/, t.key);
    const { works, idle } = skillsFor(db, effects, t.key);
    assert.equal(works.length + idle.length, db.skills.filter(s => effects.skills[s.key]).length, `${t.key}: a damage skill is missing`);
  }
});

test('a skill counts by its moves, not by an uptime of 0', () => {
  const key = n => db.skills.find(s => s.name === n).key;
  assert.equal(uptimeOf(db, key('Artillery'), 'charge-blade'), 0);
  assert.ok(names(skillsFor(db, effects, 'charge-blade').works).includes('Artillery'), 'impact phials are artillery');
  assert.ok(names(skillsFor(db, effects, 'great-sword').idle).includes('Artillery'));
  assert.ok(names(skillsFor(db, effects, 'great-sword').idle).includes('Burst'));
  assert.ok(names(skillsFor(db, effects, 'lance').idle).includes('Blunt Force'), 'limited to other types');
});

test('conditions on a skill are printed', () => {
  const text = facts(db, effects, 'great-sword');
  assert.match(text, /- Reckless: .*rules out perfect evades/);
  assert.match(text, /- Offensive Dodger: .*needs a perfect evade/);
  // a new kind of condition in effects.json has to be added to the report as well
  const shown = ['k', 'v', 'e', 'ammo', 'need', 'hp', 'play', 'roar', 'ailment', 'perfectEvade', 'noPerfectEvade', 'gaugeFull', 'late', 'note', 'types', 'id', 'uptime', 'uptimeOf', 'preset', 'group'];
  assert.deepEqual([...new Set(Object.values(effects.skills).flat().flatMap(Object.keys))].filter(k => !shown.includes(k)), []);
});

test('a single weapon can be looked up by set name', () => {
  assert.match(weaponDetail(db, 'bow', 'rathalos'), /Arrows by charge level/);
  assert.equal(weaponDetail(db, 'bow', 'no such set'), '');
});

test('each weapon type has exactly one expert agent that uses its own key', () => {
  const used = readdirSync(at('.claude/agents')).filter(f => f.endsWith('-expert.md')).map(f => {
    const text = readFileSync(at(`.claude/agents/${f}`), 'utf8');
    assert.match(text, new RegExp(`^---\nname: ${f.slice(0, -3)}\ndescription: .+\n`), f);
    return /weapon type key is `([\w-]+)`/.exec(text)?.[1];
  });
  assert.deepEqual(used.sort(), db.types.map(t => t.key).sort());
});

test('the orchestrator knows every other agent, and only agents that exist', () => {
  const agents = readdirSync(at('.claude/agents')).map(f => f.slice(0, -3)).filter(n => n !== 'orchestrator');
  const text = readFileSync(at('.claude/agents/orchestrator.md'), 'utf8').split('## How you work')[0];
  assert.deepEqual([...new Set([...text.matchAll(/`([a-z-]+)`/g)].map(m => m[1]))].sort(), agents.sort());
});
