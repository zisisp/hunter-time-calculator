import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { StoreError, buildOffers, checkCurrency, compareOffers, findSuspicious, keepJapaneseNames, lookUpText, newOffersSince, newestOffersDay, readCatalog, readJapaneseNames, readNextData, sameOffers } from './store-offers.mjs';

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const itemFile = await readJson('../data/item-values.json');
const DAY = '2026-12-25';

const item = (n, over = {}) => ({
  skuId: `web.pack${n}`,
  localizationNameKey: `sku.title.web.pack${n}`,
  price: [{ priceE6: '14990000', currency: 'USD', priceMetaData: { discountPercentage: 0 } }],
  bundledCurrency: [],
  bundledItem: [{ itemId: 'SKU_HEALTH_POTION', quantity: 20 }],
  webstoreLimitInfo: { startTimeMs: '0', endTimeMs: String(Date.UTC(2026, 11, 31, 23, 59)) },
  metadata: { FRONTEND_PURCHASE_LIMIT: '3' },
  ...over,
});

function page(extra = [], count = 10) {
  const items = [...Array.from({ length: count }, (_, i) => item(i)), ...extra];
  const names = Object.fromEntries(items.map((i) => [`title.${i.skuId}`, `Pack ${i.skuId}`]));
  return {
    props: { pageProps: {
      userCountryByIp: 'US',
      catalog: { webstoreCategories: [{ category: 'HIDDEN', items: [item('wheel')] }, { category: 'BUNDLE_PACKS', items }] },
      _nextI18Next: { initialI18nStore: { en: { common: { sku: { ...names, name: { SKU_HEALTH_POTION: 'Potion', SKU_BUNDLE_GEM: 'Bonus Gems', SKU_NEW: 'New thing', SKU_LOCKPIN: 'Something else' } } } } } },
    } },
  };
}
const build = (extra, count) => buildOffers(readCatalog(page(extra, count)), itemFile, DAY);

test('the embedded JSON is found in the page', () => {
  assert.deepEqual(readNextData('<p></p><script id="__NEXT_DATA__" type="application/json">{"a":1}</script>'), { a: 1 });
  assert.throws(() => readNextData('<html></html>'), StoreError);
  assert.throws(() => readNextData('<script id="__NEXT_DATA__">{"a":</script>'), StoreError);
});

test('texts are found when keys contain dots', () => {
  const texts = { sku: { 'name.web': { x: 'long' }, name: { web: { x: 'short', y: 'y' } } } };
  assert.equal(lookUpText(texts, 'sku.name.web.x'), 'long');
  assert.equal(lookUpText(texts, 'sku.name.web.y'), 'y');
  assert.equal(lookUpText(texts, 'sku.name'), null);
});

test('an offer gets its price, contents, limit and dates, and hidden rewards are left out', () => {
  const { data, warnings } = build();
  assert.deepEqual(warnings, []);
  assert.equal(data.offers.length, 10);
  assert.deepEqual(data.offers[0], {
    id: 'web.pack0', name: 'Pack web.pack0', category: 'BUNDLE_PACKS', price: { money: 14.99, currency: 'USD' },
    contents: [{ item: 'potion', qty: 20 }], limit: 3, to: '2026-12-31T23:59Z', source: 'https://store.monsterhunternow.com/', asOf: DAY,
  });
});

test('the bonus is taken out of a gem pack\'s total', () => {
  const { data } = build([item('g', { bundledItem: [], bundledCurrency: [{ currency: 'CURRENCY_TYPE_GEM', quantity: '2470', webstoreBonus: '1070' }] })]);
  assert.deepEqual(data.gemPacks.map((p) => [p.gems, p.bonus]), [[1400, 1070]]);
});

test('a pass counts gems paid at once, daily gems and web bonus gems', () => {
  const pass = (text) => {
    const p = page([item('p', {
      bundledCurrency: [{ currency: 'CURRENCY_TYPE_GEM', quantity: 500 }],
      bundledItem: [{ itemId: 'SKU_BUNDLE_GEM', quantity: 150 }],
      subscriptionContentCategories: [{ contents: [{ id: 'x', localizationNameKey: 'pass.text' }] }],
    })]);
    p.props.pageProps._nextI18Next.initialI18nStore.en.common.pass = { text };
    return buildOffers(readCatalog(p), itemFile, DAY);
  };
  const good = pass('A total of 2000 Gems can be obtained. You will receive 500 Gems immediately after purchase and can claim 50.');
  assert.deepEqual(good.data.offers.at(-1).contents, [{ item: 'gem', qty: 2150 }]);
  assert.deepEqual(good.warnings, []);
  assert.equal(good.data.offers.at(-1).dailyGems, 1500);
  for (const text of ['Lots of gems', 'A total of 3000 Gems can be obtained. You will receive 600 Gems immediately']) {
    const bad = pass(text);
    assert.equal(bad.data.offers.at(-1).contents[0].qty, null);
    assert.equal(bad.warnings.length, 1);
  }
});

test('an unknown or renamed item is listed without a value', () => {
  const extra = item('n', { bundledItem: [{ itemId: 'SKU_NEW', quantity: 1 }] });
  assert.equal(build([extra]).data.items.find((i) => i.name === 'New thing').gemsPerUnit, null);

  const renamed = page();
  renamed.props.pageProps._nextI18Next.initialI18nStore.en.common.sku.name.SKU_HEALTH_POTION = 'Mega Potion';
  const { data, warnings } = buildOffers(readCatalog(renamed), itemFile, DAY);
  assert.equal(data.items.find((i) => i.name === 'Mega Potion').gemsPerUnit, null);
  assert.match(warnings[0], /Mega Potion/);
});

test('it stops instead of guessing', () => {
  const bad = {
    'no price': [item('x', { price: [] })],
    'zero price': [item('x', { price: [{ priceE6: '0', currency: 'USD' }] })],
    'two prices': [item('x', { price: [{ priceE6: 1e6, currency: 'USD' }, { priceE6: 2e6, currency: 'USD' }] })],
    'no currency': [item('x', { price: [{ priceE6: 1e6 }] })],
    'mixed currencies': [item('x', { price: [{ priceE6: 1e6, currency: 'EUR' }] })],
    'no quantity': [item('x', { bundledItem: [{ itemId: 'SKU_NEW' }] })],
    'zero quantity': [item('x', { bundledItem: [{ itemId: 'SKU_NEW', quantity: 0 }] })],
    'item without a name': [item('x', { bundledItem: [{ itemId: 'SKU_UNNAMED', quantity: 1 }] })],
    'currency that is not gems': [item('x', { bundledItem: [], bundledCurrency: [{ currency: 'CURRENCY_TYPE_ZENNY', quantity: 5 }] })],
    'no contents': [item('x', { bundledItem: [] })],
    'same sku twice': [item(1)],
  };
  for (const [name, extra] of Object.entries(bad)) assert.throws(() => build(extra), StoreError, name);
  assert.throws(() => build([], 9), /only 9 offers/);
  assert.throws(() => readCatalog({ props: {} }), StoreError);
});

test('a change of day alone is no change; price changes are listed', () => {
  const { data } = build();
  const later = structuredClone(data);
  later.updated = '2026-12-26';
  later.offers.forEach((o) => { o.asOf = '2026-12-26'; });
  assert.equal(sameOffers(data, later), true);

  later.offers[0].price.money = 9.99;
  assert.equal(sameOffers(data, later), false);
  assert.equal(compareOffers(data, later).changed.length, 1);
  assert.deepEqual(findSuspicious(compareOffers(data, later), DAY), []);
  later.offers.forEach((o) => { o.price.money = 9.99; });
  assert.match(findSuspicious(compareOffers(data, later), DAY)[0], /10 of 10 known prices/);
});

test('changes that look like a broken reading are held back', () => {
  const { data } = build();
  const held = (change, day = DAY) => {
    const later = structuredClone(data);
    change(later);
    return findSuspicious(compareOffers(data, later), day).join('; ');
  };
  assert.equal(held((d) => { d.offers.reverse(); }), '');
  assert.match(held((d) => { d.offers.splice(0, 6); }), /6 of 10 offers disappeared/);
  assert.equal(held((d) => { d.offers.splice(0, 6); }, '2026-12-31'), '', 'offers past their end date may go');
  assert.match(held((d) => { d.offers[0].price.money = 0.1499; }), /went from 14.99 to 0.1499/);
  assert.match(held((d) => { d.offers.forEach((o) => { o.contents[0].qty *= 100; }); }), /contents or terms of 10/);
  assert.match(held((d) => { d.items.find((i) => i.id === 'potion').gemsPerUnit = null; }), /lost their known value: Potion/);

  const euro = structuredClone(data);
  euro.offers.forEach((o) => { o.price.currency = 'EUR'; });
  assert.throws(() => checkCurrency(data, euro), /EUR instead of USD/);
  assert.doesNotThrow(() => checkCurrency({ gemPacks: [], items: [], offers: [] }, data));
});

test('Japanese names come from the Japanese page, or from the old file when it cannot be read', () => {
  const ja = page();
  const sku = { name: { SKU_HEALTH_POTION: '回復薬' }, 'title.web.pack0': 'パック' };
  ja.props.pageProps._nextI18Next.initialI18nStore = { ja: { common: { sku } } };
  const names = readJapaneseNames(ja);
  assert.deepEqual(names, { 'web.pack0': 'パック', SKU_HEALTH_POTION: '回復薬' });
  assert.throws(() => readJapaneseNames(page()), StoreError);

  const { data: old } = buildOffers(readCatalog(page()), itemFile, DAY, names);
  assert.equal(old.offers[0].nameJa, 'パック');
  assert.equal('nameJa' in old.offers[1], false);
  const { data } = build();
  keepJapaneseNames(data, old);
  assert.equal(sameOffers(old, data), true);
});

test('the order in the store is no change', () => {
  const { data } = build();
  assert.equal(sameOffers(data, { ...data, offers: [...data.offers].reverse() }), true);
});

test('an unknown category stops, and an unmatched item never takes a known value', () => {
  const moved = page();
  moved.props.pageProps.catalog.webstoreCategories[0].category = 'PRIZE_WHEEL';
  assert.throws(() => readCatalog(moved), /unknown store category PRIZE_WHEEL/);

  const { data } = build([item('l', { bundledItem: [{ itemId: 'SKU_LOCKPIN', quantity: 1 }] })]);
  const { item: id } = data.offers.at(-1).contents[0];
  assert.equal(id, 'store-lockpin');
  assert.equal(data.items.find((i) => i.id === id).gemsPerUnit, null);
});

test('the first reading of the real store converts without surprises', async () => {
  const snapshot = await readJson('../docs/research/store-2026-12-25.json');
  const { data, warnings } = buildOffers(snapshot, itemFile, DAY);
  assert.equal(warnings.length, 4, 'the snapshot has no pass texts');
  assert.equal(data.offers.length, 42);
  assert.equal(data.gemPacks.length, 6);
});

test('a premium quest lists what it gives, and keeps its price when that cannot be read', () => {
  const reward = (id, qty, rarity) => {
    const body = [10, id.length, ...Buffer.from(id), 16, ...(qty < 128 ? [qty] : [(qty & 127) | 128, qty >> 7]), ...(rarity ? [24, rarity, 34, 8, ...Buffer.from('00002_02')] : [])];
    return [10, body.length, ...body];
  };
  const read = (data) => {
    const p = page();
    const common = p.props.pageProps._nextI18Next.initialI18nStore.en.common;
    common.item = { name: { X_PLATE: 'X Plate', ZENNY: 'Zenny' } };
    common.sku['title.web.quest'] = 'X Premium Quest';
    p.props.pageProps.catalog.webstoreCategories.push({ category: 'PREMIUM_QUESTS', items: [item('q', { skuId: 'web.quest', localizationNameKey: 'sku.title.web.quest', bundledItem: [{ itemId: 'SKU_NEW', quantity: 1 }], gameValues: { type: 'Buffer', data } })] });
    const { data: file, warnings } = buildOffers(readCatalog(p), itemFile, DAY, { X_PLATE: 'X鱗' });
    return { quest: file.offers.at(-1), warnings };
  };
  const good = read([...reward('X_PLATE', 5, 6), ...reward('ZENNY', 200), 16, 4]);
  assert.deepEqual(good.warnings, []);
  assert.deepEqual(good.quest.rewards, [{ id: 'X_PLATE', name: 'X Plate', nameJa: 'X鱗', qty: 5, rarity: 6, kind: 2 }, { id: 'ZENNY', name: 'Zenny', qty: 200 }]);
  for (const data of [undefined, [], [10, 99, 1], reward('X_PLATE', 0, 6), reward('NO_NAME', 5, 6), reward('ZENNY', 5)]) {
    const bad = read(data);
    assert.equal(bad.quest.price.money, 14.99);
    assert.equal('rewards' in bad.quest, false);
    assert.equal(bad.warnings.length, 1);
  }
});

test('the day of the newest offers ignores the ticket that is renewed every day', () => {
  const { data } = build();
  const old = { ...data, newestOffers: '2026-12-20' };
  const withNew = (offer) => ({ ...data, checked: '2026-12-28', offers: [...data.offers, { id: 'new', name: 'New', ...offer }] });
  assert.equal(newestOffersDay(old, { ...data, checked: '2026-12-28' }), '2026-12-20');
  assert.equal(newestOffersDay(old, withNew({ name: 'Ticket 12/28/2026' })), '2026-12-20');
  assert.equal(newestOffersDay(old, withNew({ from: '2026-12-27T00:00Z' })), '2026-12-27');
  assert.equal(newestOffersDay(old, withNew({})), '2026-12-28', 'without a start, the day it was first seen');
  assert.equal(newestOffersDay(old, withNew({ from: '2026-12-01T00:00Z' })), '2026-12-20', 'the day never goes back');
});

test('after a failed update, the day since when the store has new offers is known', () => {
  const { data: old } = build();
  const now = new Date('2026-12-28T02:17Z');
  const starting = (day) => item('new', { price: 'unreadable', webstoreLimitInfo: { startTimeMs: String(Date.parse(day)) } });
  assert.equal(newOffersSince(page(), old, now), null, 'nothing new, and prize wheel rewards do not count');
  assert.equal(newOffersSince(page([starting('2026-12-27')]), old, now), '2026-12-27');
  assert.equal(newOffersSince(page([starting('2026-12-01')]), old, now), '2026-12-28', 'it appeared after the last check');
  assert.equal(newOffersSince(page([item('new', { webstoreLimitInfo: undefined })]), old, now), '2026-12-28');
  assert.equal(newOffersSince(page([starting('2026-12-29')]), old, now), null, 'not on sale yet');
  assert.equal(newOffersSince(page([starting('2026-12-28')]), { ...old, newSince: '2026-12-26' }, now), '2026-12-26', 'the first day stays');
  assert.equal(newOffersSince({}, old, now), null);
});
