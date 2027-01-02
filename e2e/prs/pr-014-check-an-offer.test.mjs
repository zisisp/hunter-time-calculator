import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers } from '../site.mjs';

test('an offer typed by hand is compared with its worth, and an unclear number is not guessed', async () => {
  const page = await openOffers(), box = page.locator('details', { has: page.locator('#ownPrice') });
  await box.locator('summary').click();
  await box.getByRole('combobox', { name: 'Item' }).fill('potion');
  await box.getByRole('option', { name: 'Potion', exact: true }).click();
  await box.getByLabel('Quantity').fill('10');
  await box.locator('#ownPrice').fill('3');
  await page.locator('#ownResult', { hasText: 'You get $6 of items for $3.00' }).waitFor();
  assert.match(await page.locator('#ownResult .times').innerText(), /2\.0×/);
  await box.locator('#ownPrice').fill('1,250');
  await page.locator('#ownResult .error', { hasText: 'Type 1250 for the large number or 1.2500 for the decimal.' }).waitFor();
  await page.leave();
});

test('an item value of your own changes the offers, is remembered and can be reset', async () => {
  const page = await openOffers(), worth = page.locator('.offer', { hasText: 'Potion x50 Premium Pack' }).locator('.worth');
  const before = await worth.innerText(), open = () => page.locator('summary', { hasText: 'Item values' }).click();
  await open();
  await page.locator('#value-potion').fill('600');
  const changed = await worth.innerText();
  assert.notEqual(changed, before);
  await page.reload();
  assert.equal(await worth.innerText(), changed);
  await open();
  await page.getByRole('button', { name: 'Reset to the original values' }).click();
  assert.equal(await worth.innerText(), before);
  await page.leave();
});
