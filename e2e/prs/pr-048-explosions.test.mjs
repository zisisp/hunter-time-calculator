import test from 'node:test';
import assert from 'node:assert/strict';
import { openBuild, readCalculation } from '../site.mjs';

test('explosions count 130% on every part, so moves with them stay below the weakest part', async () => {
  for (const [weapon, move] of [['charge-blade:zino', 'Special'], ['light-gun:anja', 'Combo']]) {
    const page = await openBuild(weapon), { 'Motion values': hits } = await readCalculation(page);
    const part = Number(hits.rows.find(([name]) => name === move)[1].match(/× ([\d.]+)$/)[1]);
    assert.ok(part >= 1.3 && part < 1.4, `${weapon}: ${part}`);
    await page.leave();
  }
});
