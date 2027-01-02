import test from 'node:test';
import assert from 'node:assert/strict';
import { visitPage } from '../site.mjs';

test('the HP at which the hunt can start is 30% of the max, rounded up', async () => {
  const page = await visitPage('index.html', { settings: {} });
  await page.locator('#hpButton').click();
  for (const [max, hunt] of [[100, 30], [120, 36], [125, 38]]) {
    await page.locator('#totalValue').fill(String(max));
    assert.equal(await page.locator('#huntHp').innerText(), `${hunt} HP`);
    assert.ok((await page.locator('#spoken').textContent()).includes(`${hunt} HP`));
  }
  await page.leave();
});
