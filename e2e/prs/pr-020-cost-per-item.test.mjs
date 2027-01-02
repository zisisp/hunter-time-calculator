import test from 'node:test';
import assert from 'node:assert/strict';
import { fixture, FROZEN_OFFERS, openOffers } from '../site.mjs';

const euros = (text) => Number(text.replace(/[^\d.]/g, ''));

test('a premium quest shows what one of each material costs in the web store, the app and on sale', async () => {
  const page = await openOffers();
  await page.locator('#quest').fill('zinogre');
  await page.getByRole('option', { name: 'Zinogre', exact: true }).click();
  const rows = page.locator('.quests', { has: page.locator('#quest') }).locator('tbody tr');
  assert.deepEqual(await rows.first().locator('td').allInnerTexts(), ['$19.99', '$22.49', '$9.80']);
  const costs = await rows.evaluateAll((all) => all.slice(1).map((tr) => [Number(tr.innerText.match(/([\d,]+) in the quest/)[1].replace(',', '')), tr.querySelector('td').textContent]));
  assert.ok(costs.length >= 5);
  const sum = costs.reduce((total, [count, each]) => total + count * euros(each), 0);
  assert.ok(Math.abs(sum - 19.99) < costs.reduce((n, [count]) => n + count, 0) * 0.005 + 0.01, `the parts cost ${sum}`);
  await page.leave();
});

test('each item names the cheapest offer that has it, and driftstones can be checked', async () => {
  const page = await openOffers();
  await page.locator('summary', { hasText: 'Where each item is cheapest' }).click();
  const potion = page.locator('tr', { hasText: 'Potion x50 Premium Pack:' }).first();
  assert.match(await potion.innerText(), /^Potion\s+Booster Pack/);
  assert.equal(await potion.locator('.gain').innerText(), '$0.25');
  await page.locator('summary', { hasText: 'Check another offer' }).click();
  await page.getByRole('combobox', { name: 'Item' }).fill('drift');
  assert.ok(await page.getByRole('option', { name: 'Driftstone' }).count());
  await page.leave();
});

test('when the store has offers the page lacks, the page says so', async () => {
  const page = await openOffers({ files: { ...FROZEN_OFFERS, 'data/offers.json': { ...fixture('offers.json'), newSince: '2027-01-02' } } });
  await page.locator('.notice', { hasText: 'New offers came out on 2 January.' }).waitFor();
  await page.leave();
});
