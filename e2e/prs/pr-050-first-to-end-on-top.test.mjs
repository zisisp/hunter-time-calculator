import test from 'node:test';
import assert from 'node:assert/strict';
import { FROZEN_OFFERS, openOffers } from '../site.mjs';

test('limited offers and app quests are sorted by the one that ends first', async () => {
  const page = await openOffers();
  for (const shop of ['Web Store', 'In the app']) {
    await page.locator('#shop label', { hasText: shop }).click();
    await page.locator('#tables .intro', { hasText: shop === 'Web Store' ? 'Newest offers' : 'Last read in the app' }).first().waitFor();
    const days = (await page.locator('.limited .ends').allInnerTexts()).map((text) => Number(text.match(/in (\d+) day/)?.[1] ?? Infinity));
    assert.ok(days.length > 5);
    assert.deepEqual(days, [...days].sort((a, b) => (a === b ? 0 : a - b)), shop);
  }
  await page.leave();
});

test('an app quest is chosen like a premium quest and shows each material', async () => {
  const page = await openOffers({ storage: { 'mhn-offer-value:shop': '"app"' } });
  const section = page.locator('.quests', { has: page.locator('#questNow') }), quest = FROZEN_OFFERS['data/shop-prices.json'].appQuests.find((q) => q.name === 'Riftborne Zinogre');
  await page.locator('#questNow').fill('riftborne zinogre');
  await page.keyboard.press('Enter');
  await section.locator('.material').first().waitFor();
  assert.match(await section.locator('thead').innerText(), /2,500 Gems/);
  assert.equal(await section.locator('.material .icon').count(), quest.rewards.filter((r) => r.rarity).length);
  await page.leave();
});
