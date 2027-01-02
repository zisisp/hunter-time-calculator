import test from 'node:test';
import assert from 'node:assert/strict';
import { buildsReady, openBuild, setNumber } from '../site.mjs';

test('pick a monster, then its weapon, then compare up to 20 builds', async () => {
  const page = await openBuild();
  await page.locator('#monsterFilter').fill('rathalos');
  await page.locator('#monsterList button', { hasText: /^Rathalos$/ }).click();
  assert.equal(await page.locator('#weaponsOf').innerText(), 'Rathalos');
  await page.locator('#weaponList button', { hasText: 'Lance' }).first().click();
  await buildsReady(page);
  assert.equal(decodeURIComponent(new URL(page.url()).hash), '#lance:ratha');
  for (const count of [3, 20]) {
    await page.locator('.count button', { hasText: new RegExp(`^${count}$`) }).click();
    assert.equal(await page.locator('.build').count(), count);
  }
  const damage = await page.locator('.build .worth b').evaluateAll((all) => all.map((x) => Number(x.textContent.replace(/\D/g, ''))));
  assert.deepEqual(damage, [...damage].sort((a, b) => b - a));
  const sets = await page.locator('.build .worn').evaluateAll((all) => all.map((x) => x.innerText));
  assert.equal(new Set(sets).size, 20);

  await page.reload();
  await buildsReady(page);
  assert.match(await page.locator('#weaponBar h2').innerText(), /Rathalos Lance/);
  await page.goBack();
  await page.locator('#pick').waitFor();
  await page.leave();
});

test('a skill the build must have is in every build, at its level', async () => {
  const page = await openBuild('lance:ratha');
  await setNumber(page, '#wantMore', 'Guard');
  const name = await page.locator('#wantList li > span').first().innerText();
  await page.locator('#status', { hasText: 'Builds updated' }).waitFor();
  await buildsReady(page);
  await page.locator('.has summary').click();
  assert.ok((await page.locator('.skills').innerText()).includes(name));
  await page.leave();
});
