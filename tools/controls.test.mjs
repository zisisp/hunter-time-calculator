import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildCombos } from './combos.mjs';
import { gapsOf } from './controls.mjs';

const json = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));
const book = await json('tools/controls.json'), styles = (await json('data/styles.json')).styles, effects = await json('data/effects.json');
const live = await json('data/mhn.json'), db = { ...live, uptime: book.uptime, combos: book.combos, frames: book.frames };
const CLOSE = 0.002;
const explained = ({ levels }, gap) => {
  const ranges = Object.keys(levels).flatMap((k) => (book.differences[k] ? [book.differences[k].percent] : []));
  return Math.abs(gap) < CLOSE || (gap * 100 > Math.min(0, ...ranges.map(([low]) => low)) - 0.1 && gap * 100 < Math.max(0, ...ranges.map(([, high]) => high)) + 0.1);
};
const gaps = (row) => gapsOf(db, effects, book, row);

test('there is a control for every weapon type without a style and with each style', () => {
  const wanted = Object.entries(styles).flatMap(([type, s]) => [0, ...s.names.keys()].map((n, i) => `${type} ${i}`));
  assert.equal(wanted.length, 42);
  assert.deepEqual(book.controls.map((c) => `${c.type} ${c.style}`).sort(), wanted.sort());
});

test('every control does the damage per hit that mhn.quest says, on weak and other monsters', () => {
  for (const c of book.controls) for (const { key, gap } of gaps(c)) assert.ok(explained(c, gap), `${c.type} style ${c.style} on ${key}: ${(gap * 100).toFixed(2)}%`);
});

test('every single skill agrees with mhn.quest, apart from the differences that are explained', () => {
  const apart = new Set();
  for (const s of book.skills) for (const { key, gap } of gaps(s)) {
    if (Math.abs(gap) < CLOSE) continue;
    assert.ok(explained(s, gap), `${JSON.stringify(s.levels)} with ${s.type} on ${key}: ${(gap * 100).toFixed(2)}%`);
    apart.add(s.key);
  }
  assert.deepEqual([...apart].sort(), Object.keys(book.differences).sort());
});

test('a style uses its own version of a move', () => {
  const none = Object.fromEntries(Object.keys(styles).filter((t) => !/gun$/.test(t)).map((t) => [t, []]));
  const move = (name, mv, style) => ({ name, hits: [[mv, 1, 0]], ...(style ? { style } : {}) });
  const moves = { ...none, bowgun: [], 'charge-blade': [[move('axe-rising-slash', 1), move('axe-dash-slam', 1)]], 'shield-sword': [
    [move('chop', 10), move('scaling-slash', 64)], { style: 'perfect-rush' }, [move('rush', 100, true), move('scaling-slash', 33, true)], [move('timed-rush', 120, true), { name: 'scaling-slash', style: true }],
  ] };
  assert.deepEqual(buildCombos(moves)['shield-sword'].combos.map((c) => c.mv), [74, 133, 153]);
});

test('every weapon type has the two styles of the official help pages', () => {
  for (const t of live.types) assert.deepEqual(t.styles, styles[t.key].names);
});
