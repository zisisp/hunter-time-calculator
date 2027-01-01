import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { afterNewData, afterRelease, nextVersion } from './site-version.mjs';
import { versionText } from '../assets/site.js';

const site = { version: '1.9', updated: '2027-01-01' };

test('a release raises the version and the date', () => {
  assert.deepEqual(afterRelease(site, '2027-01-05', false), { version: '1.10', updated: '2027-01-05' });
});

test('a version chosen by hand is kept', () => {
  assert.deepEqual(afterRelease({ ...site, version: '2.0' }, '2027-01-05', true), { version: '2.0', updated: '2027-01-05' });
});

test('new data moves only the date, and never back', () => {
  assert.deepEqual(afterNewData(site, ['2027-01-03', '2026-12-30']), { version: '1.9', updated: '2027-01-03' });
  assert.deepEqual(afterNewData(site, ['2026-12-30']), site);
});

test('a version in another form is refused', () => {
  assert.throws(() => nextVersion('1.0.0'));
});

test('the published version can be shown in both languages', async () => {
  const { version, updated } = JSON.parse(await readFile(new URL('../data/site.json', import.meta.url), 'utf8'));
  nextVersion(version);
  assert.match(updated, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(versionText(site), { en: 'Version 1.9, updated 1 January 2027', ja: 'バージョン1.9（2027年1月1日更新）' });
});
