import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers } from '../site.mjs';

test('both shops say when their offers were last updated', async () => {
  const page = await openOffers();
  assert.equal(await page.locator('#webDate').innerText(), 'Updated 1 Jan');
  assert.equal(await page.locator('#appDate').innerText(), 'Updated 1 Jan');
  await page.locator('.intro', { hasText: 'Newest offers from 1 January.' }).waitFor();
  await page.leave();
});

test('after a week the app shop says that there may be newer offers', async () => {
  const page = await openOffers({ now: '2027-01-12T12:00:00Z', storage: { 'mhn-offer-value:shop': '"app"' } });
  await page.locator('.intro', { hasText: '11 days ago. There may be newer offers.' }).waitFor();
  await page.leave();
});
