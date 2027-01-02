import test from 'node:test';
import assert from 'node:assert/strict';
import { numberIn, openBuild, readCalculation, savedBuild } from '../site.mjs';

const shellsOfCombo = async (weapon, level) => {
  const page = await openBuild(weapon, { storage: savedBuild({ grade: 10, level, sc: 0 }) });
  await page.locator('#breakdown > summary').click();
  const share = page.locator('#breakdown [data-part=shells]');
  const shown = await share.count() ? numberIn(await share.locator('.amount').innerText()) : 0;
  const { 'Shells (fixed damage)': shells, Attack: attack } = await readCalculation(page);
  await page.leave();
  return { shown, shells, attack: numberIn(attack.total) };
};

test('gunlance shells are fixed damage of their own, which attack does not change', async () => {
  const low = await shellsOfCombo('gunlance:zino', 1), high = await shellsOfCombo('gunlance:zino', 5);
  const combo = ({ shells }) => shells.rows.find(([name]) => name === 'Combo').at(-1);
  assert.ok(high.shown > 0);
  assert.ok(Math.abs(high.shown - numberIn(high.shells.total)) <= 100);
  assert.ok(high.attack > low.attack);
  assert.equal(combo(low), combo(high));
  assert.deepEqual(await shellsOfCombo('lance:zino', 5).then(({ shown, shells }) => [shown, shells]), [0, undefined]);
});
