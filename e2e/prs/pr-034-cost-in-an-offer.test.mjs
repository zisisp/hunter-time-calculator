import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers } from '../site.mjs';

test('below an offer stands what each thing in it costs, next to its usual price', async () => {
  const page = await openOffers();
  const costs = async (name) => (await page.locator('.offer', { hasText: name }).first().locator('.costs li').allInnerTexts()).map((text) => text.replace(/\s+/g, ' ').trim());
  assert.deepEqual(await costs('Potion x50 Premium Pack'), ['Gems × 3,300 $0.48 per 100 usually $1.00', 'Potion × 50 $0.29 each usually $0.60']);
  assert.ok((await costs('Gem/Outfit Pack')).includes('NY Greetings B outfit, 4 parts Free'));
  await page.leave();
});

test('a price in gems is shown in money when checking another offer', async () => {
  const page = await openOffers();
  await page.locator('summary', { hasText: 'Check another offer' }).click();
  await page.locator('#ownUnit').fill('gem');
  await page.keyboard.press('Enter');
  await page.getByRole('combobox', { name: 'Item' }).fill('outfit');
  await page.getByRole('option', { name: 'Outfit', exact: true }).click();
  await page.locator('#ownPrice').fill('3000');
  await page.locator('#ownResult', { hasText: '3,000 Gems ($29.99)' }).waitFor();
  await page.leave();
});
