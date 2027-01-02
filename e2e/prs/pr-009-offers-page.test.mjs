import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { openOffers, visitPage } from '../site.mjs';
import { copyOfRepository } from '../repository.mjs';
import { savedStorePage } from '../store-page.mjs';

const starter = (page, name = 'Booster Pack') => page.locator('.offer', { hasText: name });

test('the offers open with their price and worth, in the chosen currency and language', async () => {
  const page = await openOffers();
  await starter(page).waitFor();
  for (const offer of await page.locator('.offer').all()) {
    if (await offer.evaluate((x) => x.classList.contains('ghost'))) continue;
    assert.match(await offer.locator('.price').innerText(), /^≈?\$\d+\.\d\d$/);
    assert.ok(await offer.locator('.worth').innerText());
  }
  for (const [currency, price] of [['EUR', '€17.99'], ['JPY', '¥2,100']]) {
    await page.locator('.currency').click();
    await page.locator(`#currencyMenu [value=${currency}]`).click();
    assert.equal(await starter(page).locator('.price').innerText(), price);
  }
  await page.locator('.language').click();
  await starter(page, 'ブースターパック').waitFor();
  await page.reload();
  assert.equal(await starter(page, 'ブースターパック').locator('.price').innerText(), '¥2,100');
  await page.leave();
});

test('the chosen shop is remembered', async () => {
  const page = await openOffers();
  await page.locator('#shop label', { hasText: 'In the app' }).click();
  await page.locator('#tables', { hasText: 'Last read in the app' }).waitFor();
  await page.reload();
  await page.locator('#tables', { hasText: 'Last read in the app' }).waitFor();
  await page.leave();
});

test('the page opens with the offers the site has now', async () => {
  const page = await visitPage('value.html', { settings: {} });
  await page.locator('#loading').waitFor({ state: 'hidden' });
  assert.ok(await page.locator('#tables h2').count());
  await page.leave();
});

test('the store script turns a store page into offers, keeps the old ones and refuses a broken page', (t) => {
  const copy = copyOfRepository(t), before = copy.read('data/offers.json');
  copy.write('store.html', '<html></html>');
  assert.equal(copy.run('node', 'tools/update-offers.mjs', '--from', 'store.html').status, 1);
  assert.equal(copy.read('data/offers.json'), before);

  copy.write('store.html', savedStorePage({ potions: 20, price: 14.99 }));
  const read = () => copy.run('node', 'tools/update-offers.mjs', '--from', 'store.html', '--as-of', '2027-01-02', '--accept-large-changes');
  const first = read();
  assert.match(first.text, /Updated: 10 offers/);
  const offer = JSON.parse(copy.read('data/offers.json')).offers.find((o) => o.id === 'web.pack0');
  assert.equal(offer.price.money, 14.99);
  assert.deepEqual(offer.contents, [{ item: 'potion', qty: 20 }]);
  assert.deepEqual(JSON.parse(copy.read('data/offers.previous.json')).offers, JSON.parse(before).offers);
  assert.match(read().text, /No changes\./);
  assert.ok(!fs.existsSync(copy.file('data/offers.json.tmp')));
});
