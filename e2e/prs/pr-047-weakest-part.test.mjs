import test from 'node:test';
import assert from 'node:assert/strict';
import { gameData, openBuild, readCalculation, savedBuild } from '../site.mjs';

const partOfCombo = async (weapon, monster = '') => {
  const page = await openBuild(weapon, { storage: savedBuild({ monster }) });
  const { 'Motion values': hits } = await readCalculation(page);
  await page.leave();
  return Number(hits.rows.find(([name]) => name === 'Combo')[1].match(/× ([\d.]+)$/)[1]);
};

test('hits land on the weakest part: a typical monster, or the one that is chosen', async () => {
  const [cut, blunt] = gameData().monsters.find((m) => m.key === 'ratha').soft;
  assert.equal(await partOfCombo('lance:zino'), 1.4);
  assert.equal(await partOfCombo('hammer:diab'), 1.45);
  assert.equal(await partOfCombo('hammer:zino', 'ratha'), blunt / 100);
  const other = gameData().monsters.find((m) => m.soft && m.soft[0] !== cut && m.soft[0] !== 140);
  assert.ok(Math.abs(await partOfCombo('lance:zino', other.key) - other.soft[0] / 100) < 0.011, other.name);
});
