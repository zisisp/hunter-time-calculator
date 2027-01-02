import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers } from '../site.mjs';

test('offers with an end are on top with the time left, and leave an open page when they end', async () => {
  const page = await openOffers(), potions = page.locator('.limited .offer', { hasText: 'Potion x50 Premium Pack' });
  assert.equal(await page.locator('#tables section').first().getAttribute('class'), 'limited');
  assert.match(await potions.locator('.ends').innerText(), /Ends in 5 days, 7 Jan, 23:59/);
  assert.match(await page.locator('.limited .offer', { hasText: 'Endless Paintballing Ticket' }).locator('.ends').innerText(), /The store gives no end date/);
  await page.clock.fastForward(132 * 60 * 60 * 1000);
  await potions.waitFor({ state: 'detached' });
  assert.ok(await page.locator('.limited .offer').count());
  await page.leave();
});

test('each material of a quest has its icon and its rarity in the colour of the game', async () => {
  const page = await openOffers(), materials = page.locator('.quests').first().locator('.material');
  const seen = await materials.evaluateAll((all) => all.map((m) => ({ rarity: m.innerText.match(/Rarity (\d)/)?.[1], colour: getComputedStyle(m.querySelector('.icon')).backgroundColor, icon: m.querySelector('use').getAttribute('href') })));
  assert.ok(seen.length >= 5);
  const colours = new Map(seen.map((x) => [x.rarity, x.colour]));
  assert.equal(new Set(colours.values()).size, colours.size);
  for (const { icon } of seen) assert.match(icon, /#m-\w+$/);
  await page.leave();
});
