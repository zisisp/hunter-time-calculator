import test from 'node:test';
import assert from 'node:assert/strict';
import { copyOfRepository } from '../repository.mjs';
import { visitPage, startSite } from '../site.mjs';

test('every page ends with the version and the day it was updated', async () => {
  const site = await startSite({ files: { 'data/site.json': { version: '3.7', updated: '2027-01-02' } } }), person = await site.newVisitor({ settings: {} });
  for (const name of ['index.html', 'build.html', 'value.html']) {
    const page = await person.visit(name);
    await page.locator('.page-foot .site-version', { hasText: 'Version 3.7, updated 2 January 2027' }).waitFor();
  }
  await person.leave();
});

test('without the file nothing is shown and the page works', async () => {
  const page = await visitPage('index.html', { settings: {}, files: { 'data/site.json': null } });
  await page.waitForLoadState('networkidle');
  assert.equal(await page.locator('.site-version').count(), 0);
  await page.leave();
});

test('a release raises the version on main by one step', (t) => {
  const copy = copyOfRepository(t);
  copy.write('data/site.json', '{ "version": "1.9", "updated": "2026-12-01" }\n');
  copy.commit('Set a version');
  copy.git('push', '--quiet', 'origin', 'main');
  const result = copy.run('bash', 'tools/publish-site-version.sh', 'release');
  assert.equal(result.status, 0, result.text);
  assert.deepEqual(copy.filesPublished(), ['data/site.json']);
  assert.deepEqual(JSON.parse(copy.git('show', 'origin/main:data/site.json')), { version: '1.10', updated: new Date().toISOString().slice(0, 10) });
});
