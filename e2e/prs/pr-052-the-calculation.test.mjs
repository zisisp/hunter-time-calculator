import test from 'node:test';
import assert from 'node:assert/strict';
import { numberIn, openBuild, readCalculation } from '../site.mjs';

test('each build has its calculation, closed until it is opened, and its rows add up to the damage', async () => {
  for (const weapon of ['lance:ratha', 'gunlance:zino']) {
    const page = await openBuild(weapon);
    assert.equal(await page.locator('.calculation').evaluate((x) => x.open), false);
    const steps = await readCalculation(page), best = numberIn(await page.locator('.build .worth b').first().innerText());
    assert.ok(Math.abs(numberIn(steps.Damage.total) - best) <= 50, `${weapon}: ${steps.Damage.total} is not ${best}`);
    for (const name of ['Damage', 'Attack', 'Element', 'Motion values']) {
      const { total, rows } = steps[name];
      if (!rows.length) continue;
      const sum = rows.reduce((n, row) => n + numberIn(row.at(-1)), 0);
      assert.ok(Math.abs(sum - numberIn(total)) <= rows.length, `${weapon} ${name}: ${sum} is not ${total}`);
    }
    await page.leave();
  }
});
