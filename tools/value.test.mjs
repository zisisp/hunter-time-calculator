import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  addUp, daysSince, gemPacksIn, gemRate, groupOutfits, outfitValue, hasEnded, hasStarted, itemPrices, limitedOffers, offersIn, parseAmount, priceIn, questMaterials, soonestFirst, restoreValues, splitPrice, timeLeft, timesYourMoney, toInputText, webExtras,
} from '../assets/value.js';
import { guessSettings, mergeSettings } from '../assets/site.js';
import { TEXT } from '../assets/value-text.js';

const readJson = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), 'utf8'));
const offersFile = await readJson('../data/offers.json');
const pricesFile = await readJson('../data/shop-prices.json');
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

const prices = {
  tiers: [{ USD: 1, EUR: 1.2, JPY: 140 }, { USD: 10, EUR: 12, JPY: 1400 }, { USD: 30, EUR: 36 }],
  appPacks: [{ gems: 100, USD: 1, first: true, web: 'web.pack' }, { gems: 3000, USD: 30 }],
  appPasses: [{ web: 'web.prime_hunter_pass', gems: 2000 }],
};
const data = {
  gemPacks: [{ id: 'web.pack', name: 'Pack', gems: 60, bonus: 50, price: 1, currency: 'USD', firstPurchaseGems: 40 }],
  offers: [
    { id: 'web.prime_hunter_pass', name: 'Pass', category: 'PASSES', price: { money: 10, currency: 'USD' }, contents: [{ item: 'perks', qty: 1 }, { item: 'gem', qty: 2500 }], dailyGems: 1500 },
    { id: 'bundle', name: 'Bundle', category: 'BUNDLE_PACKS', price: { money: 10, currency: 'USD' }, contents: [{ item: 'gem', qty: 5 }], to: '2026-12-31T23:59Z' },
  ],
};
const NOW = new Date('2026-12-25T12:00Z');

test('a price uses the shop\'s own tier, and an estimate only without one', () => {
  assert.deepEqual(priceIn('USD', 7.77, prices.tiers), { amount: 7.77, estimated: false });
  assert.deepEqual(priceIn('EUR', 10, prices.tiers), { amount: 12, estimated: false });
  assert.deepEqual(priceIn('JPY', 30, prices.tiers), { amount: 4200, estimated: true });
  assert.deepEqual(priceIn('EUR', 20, prices.tiers), { amount: 23.99, estimated: true });
  assert.equal(priceIn('GBP', 10, prices.tiers), null);
  assert.equal(priceIn('EUR', null, prices.tiers), null);
});

test('the app sells the passes at its own gem amounts and no web bundles', () => {
  assert.deepEqual(offersIn('web', data, prices, NOW).map((o) => o.id), ['web.prime_hunter_pass', 'bundle']);
  const app = offersIn('app', data, prices, NOW);
  assert.deepEqual(app.map((o) => o.contents.at(-1).qty), [2000]);
  assert.equal(data.offers[0].contents[1].qty, 2500, 'the data itself is not changed');
  assert.equal(offersIn('web', data, prices, new Date('2027-01-01T00:00Z')).length, 1, 'ended offers are left out');
});

test('gem packs count the bonus and say what is for the first purchase', () => {
  const web = gemPacksIn('web', data, prices, NOW);
  assert.deepEqual(web.map((p) => [p.gems, p.first, p.daily]), [[2500, false, true], [110, true, false]]);
  assert.deepEqual(gemPacksIn('app', data, prices, NOW).map((p) => p.gems), [2000, 100, 3000]);
});

test('the web store extra is the difference for the same money', () => {
  assert.deepEqual(webExtras(data, prices, NOW).map((p) => [p.id, p.appGems, p.gems, p.extra]),
    [['web.prime_hunter_pass', 2000, 2500, 500], ['web.pack', 100, 110, 10]]);
});

test('gems are counted at the regular pack of the app, in the chosen currency', () => {
  near(gemRate(prices, 'EUR').perGem, 36 / 3000);
});

test('contents add up, and a missing value makes the total a minimum', () => {
  const valueOf = (id) => ({ a: 50, b: 0 }[id] ?? null);
  assert.deepEqual(addUp([{ item: 'a', qty: 2 }, { item: 'b', qty: 9 }], valueOf), { rows: [{ item: 'a', qty: 2, gems: 100 }, { item: 'b', qty: 9, gems: 0 }], gems: 100, isMinimum: false });
  assert.equal(addUp([{ item: 'a', qty: 2 }, { item: 'x', qty: 1 }], valueOf).isMinimum, true);
  assert.equal(addUp([{ item: 'a', qty: null }], valueOf).gems, null);
  assert.equal(addUp([], valueOf).gems, null);
});

test('times your money: below 1 is never rounded up to 1, and an unknown worth gives nothing', () => {
  assert.equal(timesYourMoney(21, 10), 2.1);
  assert.equal(timesYourMoney(9.9, 10), 0.9);
  assert.equal(timesYourMoney(10, 10), 1);
  assert.equal(timesYourMoney(null, 10), null);
  assert.equal(timesYourMoney(5, 0), null);
});

test('dates', () => {
  assert.equal(hasEnded({ to: '2026-12-25T11:59Z' }, NOW), true);
  assert.equal(hasEnded({}, NOW), false);
  assert.equal(hasStarted({ from: '2026-12-26T00:00Z' }, NOW), false);
  assert.equal(hasStarted({}, NOW), true);
  assert.equal(daysSince('2026-12-21', NOW), 4);
  assert.equal(daysSince('', NOW), null);
});

test('typed numbers: point or comma, and no guessing', () => {
  const good = { '12': 12, '9.99': 9.99, '9,99': 9.99, '0,125': 0.125, '.5': 0.5, '12.': 12, '1 250': 1250, '1,234.5': 1234.5, '1.234,5': 1234.5, '1,234,567': 1234567 };
  for (const [text, value] of Object.entries(good)) assert.deepEqual(parseAmount(text), { value, error: '' }, text);
  assert.deepEqual(parseAmount('  '), { value: null, error: '' });
  for (const text of ['abc', '-3', '1e5', '.', '1.2.3', '12,34.5', '1,234.5.6']) assert.equal(parseAmount(text).error, 'badNumber', text);
  assert.deepEqual(parseAmount('1,250'), { value: null, error: 'ambiguous', whole: '1250', decimal: '1.2500' });
  assert.equal(parseAmount('1.2500').value, 1.25);
  for (const n of [0, 5, 0.125, 1.667, 1250, 12.5]) assert.equal(parseAmount(toInputText(n)).value, n);
});

test('saved item values survive only while they make sense', () => {
  const items = [{ id: 'a' }, { id: 'b' }];
  assert.deepEqual([...restoreValues([{ id: 'a', gems: 7 }, { id: 'gone', gems: 1 }, { id: 'b', gems: 'x' }, null], items)], [['a', 7]]);
  assert.equal(restoreValues('nonsense', items).size, 0);
});

test('a new visitor gets a fitting language and currency, and a saved choice wins', () => {
  assert.deepEqual(guessSettings('el-GR', 'Europe/Athens'), { lang: 'en', currency: 'EUR' });
  assert.deepEqual(guessSettings('ja-JP', 'Asia/Tokyo'), { lang: 'ja', currency: 'JPY' });
  assert.deepEqual(guessSettings('en-US', 'America/New_York'), { lang: 'en', currency: 'USD' });
  assert.deepEqual(mergeSettings({ lang: 'en', currency: 'EUR' }, { lang: 'ja', currency: 'XXX' }), { lang: 'ja', currency: 'EUR' });
  assert.deepEqual(mergeSettings({ lang: 'en', currency: 'EUR' }, null), { lang: 'en', currency: 'EUR' });
});

test('both languages have the same texts with the same blanks', () => {
  assert.deepEqual(Object.keys(TEXT.ja), Object.keys(TEXT.en));
  const blanks = (text) => (text.match(/\{\w+\}/g) ?? []).sort();
  for (const key of Object.keys(TEXT.en)) assert.deepEqual(blanks(TEXT.ja[key]), blanks(TEXT.en[key]), key);
});

test('data/offers.json: every offer refers to a known item and every number has a source and a date', () => {
  const ids = new Set(offersFile.items.map((i) => i.id));
  for (const offer of offersFile.offers) for (const { item } of offer.contents) assert.ok(ids.has(item), `${offer.id}: unknown item ${item}`);
  for (const entry of [...offersFile.gemPacks, ...offersFile.items.filter((i) => i.gemsPerUnit !== null), ...offersFile.offers]) {
    assert.ok(entry.source && entry.asOf, `${entry.id} needs source and asOf`);
  }
});

test('data/shop-prices.json: tiers rise in every currency and the page can use the file', () => {
  for (const currency of ['USD', 'EUR', 'JPY']) {
    const known = pricesFile.tiers.map((t) => t[currency]).filter((n) => n !== undefined);
    assert.ok(known.length > 3 && known.every((n, i) => n > 0 && (i === 0 || n > known[i - 1])), currency);
    assert.ok(gemRate(pricesFile, currency).perGem > 0);
  }
  assert.ok(pricesFile.asOf && pricesFile.sources.every((s) => s.url.startsWith('https://')));
});

test('a price is split over the contents, and nothing is guessed about two unknown items', () => {
  const valueOf = (id) => ({ gem: 1, a: 60, b: 30 }[id] ?? null);
  const each = (contents, price = 10) => splitPrice(contents, price, valueOf, 0.005).map((r) => r.each);
  const [gem, a] = each([{ item: 'gem', qty: 400 }, { item: 'a', qty: 10 }]);
  near(gem, 0.01);
  near(a, 0.6);
  near(400 * gem + 10 * a, 10);
  const [known, stone] = each([{ item: 'a', qty: 10 }, { item: 'driftstone', qty: 7 }]);
  near(known, 0.3);
  near(stone, 1);
  assert.deepEqual(each([{ item: 'driftstone', qty: 5 }]), [2]);
  near(each([{ item: 'gem', qty: 4000 }, { item: 'driftstone', qty: 5 }])[1], 0);
  near(each([{ item: 'gem', qty: 4000 }, { item: 'driftstone', qty: 5 }])[0], 10 / 4000);
  assert.deepEqual(each([{ item: 'x', qty: 1 }, { item: 'y', qty: 1 }, { item: 'a', qty: 1 }]), [null, null, null]);
  assert.deepEqual(each([{ item: 'driftstone', qty: 2 }, { item: 'driftstone', qty: 3 }]), [2], 'the same item twice');
  assert.deepEqual(each([{ item: 'driftstone', qty: 2 }, { item: 'driftstone', qty: null }]), [null]);
  assert.deepEqual(each([{ item: 'a', qty: null }]), [null]);
});

test('each item lists its offers, cheapest first, without gems, passes and quests', () => {
  const offer = (id, price, contents, category = 'BUNDLE_PACKS') => ({ id, category, price, contents });
  const list = itemPrices([
    offer('dear', 10, [{ item: 'a', qty: 5 }]), offer('cheap', 10, [{ item: 'a', qty: 10 }, { item: 'gem', qty: 1 }]),
    offer('pass', 1, [{ item: 'a', qty: 10 }], 'PASSES'), offer('quest', 1, [{ item: 'q', qty: 1 }], 'PREMIUM_QUESTS'),
  ], (o) => o.price, (id) => ({ a: 60, gem: 1 }[id] ?? null), 0.005);
  assert.deepEqual(list.map((i) => [i.item, i.places.map((p) => p.offer.id)]), [['a', ['cheap', 'dear']]]);
});

test('the materials of a quest pay its whole price together, rarest first', () => {
  const rewards = [{ id: 'SCALE', qty: 25, rarity: 1 }, { id: 'ZENNY', qty: 20000 }, { id: 'PLATE', qty: 5, rarity: 6 }];
  const materials = questMaterials({ rewards });
  assert.deepEqual(materials.map((m) => [m.id, m.share]), [['PLATE', 0.1], ['SCALE', 0.02]]);
  near(materials.reduce((sum, m) => sum + m.share * m.qty, 0), 1);
  for (const quest of offersFile.offers.filter((o) => o.rewards)) near(questMaterials(quest).reduce((sum, m) => sum + m.share * m.qty, 0), 1);
  assert.ok(pricesFile.appQuest.gems > pricesFile.appQuest.saleGems && pricesFile.appQuest.source.startsWith('https://'));
});

test('limited offers: packs and offers on sale now, the one that ends first on top, without the quests', () => {
  const now = new Date('2027-01-05T00:00Z');
  const file = {
    gemPacks: [{ id: 'always', gems: 1, bonus: 0, price: 1 }, { id: 'pack', gems: 100, bonus: 20, price: 5, to: '2027-01-09T00:00Z' }],
    offers: [
      { id: 'no-end', category: 'LIMITED_TIME', contents: [] }, { id: 'first', to: '2027-01-06T00:00Z', contents: [] },
      { id: 'ended', to: '2027-01-04T00:00Z', contents: [] }, { id: 'later', from: '2027-01-06T00:00Z', to: '2027-01-07T00:00Z', contents: [] },
      { id: 'quest', to: '2027-01-08T00:00Z', rewards: [], contents: [] }, { id: 'pass', category: 'PASSES', contents: [] },
    ],
  };
  const list = limitedOffers(file, now);
  assert.deepEqual(list.map((o) => o.id), ['first', 'pack', 'no-end']);
  assert.deepEqual(list[1].contents, [{ item: 'gem', qty: 120 }]);
  assert.equal(list[1].price.money, 5);
});

test('the offer that ends first comes first, and one without an end comes last', () => {
  const order = [{ id: 'open' }, { id: 'late', to: '2027-01-17T23:59Z' }, { id: 'soon', to: '2027-01-03T23:59Z' }, { id: 'late-too', to: '2027-01-17T23:59Z' }].sort(soonestFirst);
  assert.deepEqual(order.map((o) => o.id), ['soon', 'late', 'late-too', 'open']);
});

test('time left is given in the largest whole unit', () => {
  const left = (to) => Object.values(timeLeft(to, new Date('2027-01-05T00:00Z'))).join(' ');
  assert.equal(left('2027-01-07T23:59Z'), 'day 2');
  assert.equal(left('2027-01-05T23:59Z'), 'hour 23');
  assert.equal(left('2027-01-05T00:30Z'), 'minute 30');
});

test('the parts of an outfit count as one thing, so its price can be worked out', () => {
  const contents = [{ item: 'gem', qty: 100 }, { item: 'layered-armor-x-b-layered-chest', qty: 1 }, { item: 'layered-armor-x-b-layered-legs', qty: 1 }];
  const grouped = groupOutfits(contents);
  assert.deepEqual(grouped.map((c) => [c.item, c.qty, c.parts?.length]), [['gem', 100, undefined], ['outfit-x-b', 1, 2]]);
  assert.deepEqual(splitPrice(grouped, 10, (id) => (id === 'gem' ? 1 : null), 0.04).map((r) => r.each), [0.04, 6]);
});

test('an outfit is worth what the visitor says its parts are worth, and unknown while one is', () => {
  const values = { chest: 1000, legs: 500, arms: null };
  const valueOf = (id) => values[id];
  assert.equal(outfitValue(['chest', 'legs'], valueOf), 1500);
  assert.equal(outfitValue(['chest', 'arms'], valueOf), null);
});

test('the offers of the app name known items, have one price and an end, and disappear after it', () => {
  const ids = new Set(offersFile.items.map((i) => i.id));
  for (const offer of pricesFile.appOffers) {
    assert.ok(offer.contents.every((c) => ids.has(c.item) && c.qty > 0), offer.id);
    assert.ok(Object.keys(offer.price).length === 1 && Object.values(offer.price)[0] > 0 && Date.parse(offer.to), offer.id);
  }
  const shown = (now) => offersIn('app', offersFile, pricesFile, new Date(now)).filter((o) => o.id.startsWith('app.')).length;
  assert.equal(shown('2027-01-01T12:00Z'), pricesFile.appOffers.length);
  assert.equal(shown('2027-03-01T00:00Z'), 0);
  const worthOf = (id) => pricesFile.appOffers.find((o) => o.id === id).contents.reduce((sum, c) => sum + c.qty * offersFile.items.find((i) => i.id === c.item).gemsPerUnit, 0);
  assert.equal(worthOf('app.hunt-support-jan'), 4800);
  assert.equal(worthOf('app.winter-2026'), 5550);
  for (const quest of pricesFile.appQuestsNow) {
    assert.ok(quest.name && quest.nameJa && quest.gems > 0 && Date.parse(quest.to), quest.name);
    assert.ok(quest.rewards.every((r) => r.name && r.nameJa && r.qty > 0 && r.rarity && r.kind), quest.name);
    near(questMaterials(quest).reduce((sum, m) => sum + m.share * m.qty, 0), 1);
  }
  assert.ok(pricesFile.looks.every((look) => look.gems > 0 && (look.to || (look.sold && look.source))));
});
