import test from 'node:test';
import assert from 'node:assert/strict';
import { gameData, openBuild } from '../site.mjs';

for (const weapon of ['hammer:espi', 'hammer:carnival-26']) {
  test(`${weapon} offers its styles, and says so while the bonuses are not published`, async () => {
    const [type, set] = weapon.split(':'), { sc } = gameData().weapons.find((w) => w.type === type && w.set === set);
    const page = await openBuild(weapon);
    assert.deepEqual(await page.locator('#answer .switch').first().locator('button').evaluateAll((all) => all.map((b) => b.firstChild.textContent)), ['No style', 'Water Strike', 'Impact Crater']);
    assert.equal(await page.getByText('bonuses of this weapon are not published yet').count() > 0, sc === 'unknown');
    await page.leave();
  });
}

test('no weapon that can be customized is without its styles', () => {
  const { weapons, sc } = gameData();
  assert.deepEqual(weapons.filter((w) => w.sc && !sc[w.sc]?.[5]).map((w) => `${w.set} ${w.type}`), []);
});
