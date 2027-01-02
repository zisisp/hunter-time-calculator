import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers } from '../site.mjs';

test('each offer says how many times its price it is worth, and the passes stand apart', async () => {
  const page = await openOffers();
  const booster = page.locator('.offer', { hasText: 'Booster Pack' });
  assert.match(await booster.locator('.times').innerText(), /^2\.4×\s+the value/);
  const passes = page.locator('.passes');
  assert.deepEqual(await passes.locator('.title').allInnerTexts(), ['Prime Hunter Pass', 'Extreme Hunter Pass']);
  assert.equal(await passes.locator('.times').count(), 0);
  await page.leave();
});

test('only the app price of a quest carries its own date', async () => {
  const page = await openOffers();
  await page.locator('.quests .footnotes', { hasText: 'Web Store prices are checked every day. The app price is from 1 January 2027, the sale price from 9 March 2026.' }).waitFor();
  await page.leave();
});
