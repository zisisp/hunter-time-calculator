import test from 'node:test';
import assert from 'node:assert/strict';
import { gameData, openBuild, savedBuild } from '../site.mjs';

const assumed = async (monster) => {
  const page = await openBuild('lance:zino', { storage: savedBuild({ monster }) });
  await page.locator('.calculation summary').click();
  const text = await page.locator('.calculation .assumed').innerText();
  await page.leave();
  return text;
};

test('the calculation says what it assumes about the monster, or what the chosen one takes', async () => {
  const { soft, weak } = gameData().monsters.find((m) => m.key === 'ratha');
  assert.equal(await assumed('ratha'), `Against Rathalos: its weakest part takes ${soft[0]}% from this weapon, and Thunder counts ${weak.thunder}%.`);
  assert.match(await assumed(''), /^No monster is picked, so this assumes a typical one: its weakest part takes 140%, and it is weak to Thunder/);
});
