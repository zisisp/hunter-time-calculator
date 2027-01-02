import test from 'node:test';
import assert from 'node:assert/strict';
import { buildsReady, gameData, openBuild, rankingReady } from '../site.mjs';

test('start from a weapon type and choose the monster it is made from', async () => {
  const page = await openBuild();
  await page.getByRole('button', { name: 'Start from a weapon' }).click();
  await page.locator('#monsterList button', { hasText: 'Lance' }).first().click();
  await page.locator('#monsterFilter').fill('rathalos');
  await page.locator('#weaponList button', { hasText: /^Rathalos/ }).click();
  await buildsReady(page);
  assert.equal(await page.locator('#weaponBar h2').innerText(), 'Rathalos Lance');
  await page.leave();
});

test('the ranking can be narrowed to a weapon type and an element', async () => {
  const page = await openBuild('lance:ratha'), { weapons, sets } = gameData();
  await page.locator('#rankBox > summary').click();
  await page.locator('[data-rank="element:ice"]').click();
  await rankingReady(page);
  assert.match(await page.locator('#rankTitle').innerText(), /Lance/);
  const ice = new Set(weapons.filter((w) => w.type === 'lance' && w.ele === 'ice').map((w) => sets.find((s) => s.key === w.set).name));
  const names = await page.locator('#ranking li button > span:nth-child(2)').evaluateAll((all) => all.map((x) => x.firstChild.textContent));
  assert.ok(names.length);
  for (const name of names) assert.ok(ice.has(name), `${name} is not an ice lance`);
  await page.locator('#ranking button').first().click();
  await buildsReady(page);
  assert.equal(await page.locator('#weaponBar h2').innerText(), `${names[0]} Lance`);
  await page.leave();
});
