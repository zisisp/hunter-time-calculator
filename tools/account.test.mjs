import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeChoices, hasUnsaved } from '../assets/account-sync.js';

const NAMES = ['settings', 'maxHp', 'build'];
const merge = (device, cloud, lastSynced) => mergeChoices(NAMES, device, cloud, lastSynced);

test('a first sign-in sends the choices of the device to the account', () => {
  assert.deepEqual(merge({ maxHp: '120' }, {}), { merged: { maxHp: '120' }, toDevice: {}, toCloud: { maxHp: '120' } });
});

test('a new device takes what the account has and adds what it lacks', () => {
  assert.deepEqual(merge({ maxHp: '100', build: 'b' }, { maxHp: '120' }),
    { merged: { maxHp: '120', build: 'b' }, toDevice: { maxHp: '120' }, toCloud: { build: 'b' } });
});

test('a change on the device wins over the account', () => {
  const { toDevice, toCloud } = merge({ maxHp: '130' }, { maxHp: '125' }, { maxHp: '120' });
  assert.deepEqual([toDevice, toCloud], [{}, { maxHp: '130' }]);
});

test('a change on another device arrives when nothing changed here', () => {
  const { toDevice, toCloud } = merge({ maxHp: '120', settings: 's2' }, { maxHp: '125', settings: 's1' }, { maxHp: '120', settings: 's1' });
  assert.deepEqual([toDevice, toCloud], [{ maxHp: '125' }, { settings: 's2' }]);
});

test('defaults written by a page opened for the first time do not replace the account', () => {
  assert.deepEqual(merge({ build: 'defaults' }, { build: 'chosen' }, { maxHp: '120' }).toDevice, { build: 'chosen' });
});

test('a choice made by hand wins even when it was never synced here', () => {
  const { merged, toCloud } = mergeChoices(NAMES, { maxHp: '140' }, { maxHp: '120' }, { settings: 's' }, ['maxHp']);
  assert.deepEqual([merged, toCloud], [{ maxHp: '140' }, { maxHp: '140' }]);
});

test('a browser that lost its data gets it back', () => {
  assert.deepEqual(merge({}, { maxHp: '120' }, { maxHp: '120' }).toDevice, { maxHp: '120' });
});

test('only a real difference counts as unsaved', () => {
  assert.equal(hasUnsaved({ maxHp: '120' }, { maxHp: '120', build: 'b' }), false);
  assert.equal(hasUnsaved({ maxHp: '121' }, { maxHp: '120' }), true);
  assert.equal(hasUnsaved({ maxHp: '120' }), true);
});
