import test from 'node:test';
import assert from 'node:assert/strict';
import { buildsReady, openBuild, openOffers, setNumber } from '../site.mjs';

test('no page has a dropdown that cannot be typed in', async () => {
  for (const page of [await openBuild('lance:ratha'), await openOffers()]) {
    await page.locator('input[role=combobox]').first().waitFor({ state: 'attached' });
    assert.equal(await page.locator('select').count(), 0);
    await page.leave();
  }
});

test('typing a number in any list of the build page chooses exactly that number', async () => {
  const page = await openBuild('lance:ratha'), saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('mhn-helper:build')));
  await setNumber(page, '#grade', 1);
  assert.equal((await saved()).grade, 1);
  await setNumber(page, '#grade', 9);
  await setNumber(page, '#level', 3);
  await setNumber(page, '#monster', 'zinogre');
  await page.locator('#choices [data-sheet=optionsSheet]').click();
  await setNumber(page, '#armorGrade', 8);
  await setNumber(page, '#sc', 10);
  await page.locator('#optionsSheet summary', { hasText: 'The hunt' }).click();
  await setNumber(page, '#counters', 8);
  const { grade, level, armorGrade, sc, counters, monster } = await saved();
  assert.deepEqual({ grade, level, armorGrade, sc, counters, monster }, { grade: 9, level: 3, armorGrade: 8, sc: 10, counters: 8, monster: 'zino' });
  await page.locator('#optionsSheet .see').click();
  await buildsReady(page);
  await page.leave();
});

test('a quest and the currency of an offer can be typed', async () => {
  const page = await openOffers();
  await setNumber(page, '#quest', 'tigrex');
  assert.match(await page.locator('#quest').inputValue(), /Tigrex/);
  await page.locator('summary', { hasText: 'Check another offer' }).click();
  await setNumber(page, '#ownUnit', 'gem');
  assert.equal(await page.locator('#ownUnit').inputValue(), 'Gems');
  await page.leave();
});
