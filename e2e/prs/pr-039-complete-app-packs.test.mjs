import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers } from '../site.mjs';

test('a pack of the app counts everything in it, not only the items its card shows', async () => {
  const page = await openOffers();
  await page.locator('#shop label', { hasText: 'In the app' }).click();
  const pack = (name) => page.locator('.offer').filter({ has: page.locator('h3', { hasText: name }) });
  const expansion = pack(/^Expansion Pack \(NY\)$/);
  assert.match(await expansion.locator('.times').innerText(), /^2\.0×/);
  assert.equal(await expansion.locator('.costs li', { hasText: 'Potion × 20' }).count(), 1);
  assert.equal(await pack(/^Hunt Support Pack \(January\)$/).locator('.costs li').count(), 6);
  await page.leave();
});
