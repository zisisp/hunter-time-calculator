import test from 'node:test';
import assert from 'node:assert/strict';
import { gameData, openBuild } from '../site.mjs';

const damageOf = (page) => page.locator('#weaponList button').evaluateAll((all) => all.map((b) => Number(b.innerText.match(/([\d,]+) damage/)?.[1].replaceAll(',', ''))));

test('the element stands next to the weapon type, and the monsters are sorted by damage', async () => {
  const page = await openBuild();
  await page.getByRole('button', { name: 'Start from a weapon' }).click();
  await page.locator('#monsterList button', { hasText: 'Lance' }).first().click();
  const elements = await page.locator('#pickElement button').allInnerTexts(), owned = new Set(gameData().weapons.filter((w) => w.type === 'lance').map((w) => w.ele));
  assert.equal(elements.length, owned.size + 1);
  await page.locator('#pickElement button', { hasText: 'Ice' }).click();
  await page.locator('#weaponList[aria-busy=false]').waitFor({ timeout: 40_000 });
  const damage = await damageOf(page);
  assert.ok(damage.length > 1 && damage.every((n) => n > 0));
  assert.deepEqual(damage, [...damage].sort((a, b) => b - a));
  for (const text of await page.locator('#weaponList button small').allInnerTexts()) assert.match(text, /^Ice, /);
  assert.equal(await page.locator('[data-rank="element:ice"]').getAttribute('aria-pressed'), 'true');
  await page.leave();
});

test('a monster with weapons of more than one element has a heading for each', async () => {
  const { weapons, sets } = gameData(), kinds = new Map();
  for (const w of weapons) kinds.set(w.set, (kinds.get(w.set) ?? new Set()).add(w.ele));
  const [key] = [...kinds].find(([set, elements]) => elements.size > 1 && !sets.find((s) => s.key === set).event);
  const page = await openBuild();
  await page.locator(`#monsterList [data-left="${key}"]`).click();
  assert.equal(await page.locator('#weaponList .combo-group').count(), kinds.get(key).size);
  await page.leave();
});
