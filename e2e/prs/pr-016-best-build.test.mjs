import test from 'node:test';
import assert from 'node:assert/strict';
import { buildsReady, numberIn, openBuild, sameSet } from '../site.mjs';

const bestDamage = async (page) => numberIn(await page.locator('.build .worth b').first().innerText());

test('a weapon gets its best set, and a piece the hunter does not have is replaced', async () => {
  const page = await openBuild('lance:ratha');
  assert.equal(await page.locator('.build').first().locator('.worn > span').count(), 5);
  const best = await bestDamage(page), worn = await sameSet(page);
  assert.ok(best > 10_000);
  await page.locator('.skip').first().click();
  await page.waitForFunction((before) => document.querySelector('.build .worn')?.innerText !== before, worn);
  await buildsReady(page);
  assert.ok(await bestDamage(page) <= best);
  await page.leave();
});

test('each style has its own best set', async () => {
  const page = await openBuild('lance:ratha'), styles = page.locator('#answer .switch').first().locator('button');
  assert.deepEqual(await styles.evaluateAll((all) => all.map((b) => b.firstChild.textContent)), ['No style', 'Shield Tackle', 'Insta-Block']);
  for (const style of await styles.all()) {
    await style.click();
    await buildsReady(page);
    assert.equal(numberIn(await page.locator('#answer .switch [aria-pressed=true] small').first().innerText()), await bestDamage(page));
  }
  await page.leave();
});
