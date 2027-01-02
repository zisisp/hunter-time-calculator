import test from 'node:test';
import assert from 'node:assert/strict';
import { buildsReady, openBuild, sameSet, savedBuild } from '../site.mjs';

const openOptions = async (page, part) => {
  await page.locator('#choices [data-sheet=optionsSheet]').click();
  if (part) await page.locator('#optionsSheet summary', { hasText: part }).click();
};

test('what is left out is named on the page, and each can be put back on its own', async () => {
  const page = await openBuild('lance:ratha'), names = () => page.locator('#answer .chosen li').allInnerTexts();
  const before = await sameSet(page);
  await page.locator('.skip').first().click();
  await page.locator('#answer .chosen li', { hasText: 'Head' }).waitFor();
  await buildsReady(page);
  assert.equal((await names()).length, 2);
  await page.locator('#answer .chosen li', { hasText: 'Head' }).locator('button').click();
  await page.waitForFunction((set) => document.querySelector('.build .worn')?.innerText === set, before);
  assert.equal((await names()).length, 1);
  await page.leave();
});

test('without driftstones no piece has one, and the mysterious ones cannot be asked for', async () => {
  const page = await openBuild('lance:ratha');
  assert.ok(await page.locator('.gear .stone').count());
  await openOptions(page, 'The hunt');
  assert.equal(await page.locator('#events').isChecked(), false);
  await page.locator('#driftstones').uncheck();
  assert.equal(await page.locator('#eventsField').isVisible(), false);
  await page.locator('#optionsSheet .see').click();
  await page.waitForFunction(() => document.querySelector('.gear') && !document.querySelector('.gear .stone'));
  await page.leave();
});

test('situational skills count only when they are allowed, and only then is there a choice of health', async () => {
  const page = await openBuild('lance:ratha');
  const health = page.locator('#answer .switch button', { hasText: 'Below 30%' });
  assert.equal(await health.count(), 0);
  await openOptions(page, 'The hunt');
  await page.locator('#situational').check();
  await page.locator('#optionsSheet .see').click();
  await health.waitFor();
  await page.leave();
});

test('the results say that a teammate is assumed', async () => {
  const page = await openBuild('lance:ratha', { storage: savedBuild({ poison: true }) });
  await page.locator('#answer', { hasText: 'Assumes a teammate poisons the monster.' }).waitFor();
  await page.leave();
});
