import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers } from '../site.mjs';

const openApp = async (now) => {
  const page = await openOffers(now ? { now } : {});
  await page.locator('#shop label', { hasText: 'In the app' }).click();
  await page.locator('#tables', { hasText: 'Last read in the app' }).waitFor();
  return page;
};

test('the app shop shows its offers in money and gems, and its outfits beside earlier ones', async () => {
  const page = await openApp();
  const potions = page.locator('.limited .offer').filter({ has: page.locator('h3', { hasText: /^Potion\s×\s50$/ }) });
  assert.equal(await potions.locator('.price').innerText(), '$24.99');
  assert.match(await potions.locator('.worth').innerText(), /2,500 gems/);
  const looks = page.locator('.looks');
  assert.match(await looks.locator('tr', { hasText: 'NY Greetings A outfit' }).innerText(), /\$10\.00\s+1,000 gems/);
  assert.match(await looks.locator('tr', { hasText: 'Seaside A outfit' }).innerText(), /sold in July 2024/);
  await page.leave();
});

test('what has ended disappears by itself', async () => {
  const page = await openApp('2027-02-01T12:00:00Z');
  assert.equal(await page.locator('.limited').count(), 0);
  assert.equal(await page.locator('.looks', { hasText: 'NY Greetings A' }).count(), 0);
  await page.leave();
});
