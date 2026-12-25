// Run with: node --test tools/value.test.mjs
// Names and numbers here are arithmetic inputs, not game prices.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  parseAmount, toInputText, gemsToMoney, costPer100, rankPacks, defaultPack,
  evaluateOffer, normaliseData, restoreValues, restorePrices, termsText, hasEnded, hasStarted, daysSince,
} from '../assets/value.js';

const pack = (id, gems, price, currency = 'EUR', bonus = 0) => ({ id, name: id, gems, bonus, price, currency });
const row = (name, qty, gemsPerUnit, needed = true) => ({ name, qty, gemsPerUnit, needed });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`);

test('gems convert to money at the pack rate, bonus included', () => {
  near(gemsToMoney(50, pack('a', 200, 4)), 1);
  near(gemsToMoney(50, pack('a', 150, 4, 'EUR', 50)), 1);
  near(costPer100(pack('a', 400, 10)), 2.5);
  assert.equal(gemsToMoney(0, pack('a', 200, 4)), 0);
});

test('a pack without gems, price or currency converts nothing', () => {
  for (const bad of [null, pack('a', 0, 4), pack('a', 200, 0), pack('a', 200, null), pack('a', 200, 4, '')]) {
    assert.equal(gemsToMoney(50, bad), null);
  }
  assert.equal(gemsToMoney(null, pack('a', 200, 4)), null);
});

test('packs are ranked within a currency only', () => {
  const groups = rankPacks([pack('a', 100, 5), pack('b', 1000, 20), pack('c', 100, 1, 'USD')]);
  assert.deepEqual(groups.map((g) => [g.currency, g.entries.map((e) => [e.pack.id, e.cheapest])]), [
    ['EUR', [['b', true], ['a', false]]],
    ['USD', [['c', false]]],
  ]);
  assert.equal(defaultPack([pack('a', 100, 5), pack('b', 1000, 20), pack('c', 100, 1, 'USD')], 'USD').id, 'c');
  assert.equal(defaultPack([pack('a', 100, 5), pack('b', 1000, 20)], 'GEMS').id, 'b');
  assert.equal(defaultPack([], 'EUR'), null);
});

test('an offer priced in gems needs no pack', () => {
  const r = evaluateOffer({ rows: [row('A', 10, 30), row('B', 1, 100)], price: { gems: 300 }, pack: null });
  assert.equal(r.status, 'ok');
  assert.equal(r.totalGems, 400);
  assert.equal(r.totalMoney, null);
  near(r.differencePct, 25);
  near(r.gemsPerGemPaid, 4 / 3);
  assert.equal(r.gemsPerMoneyPaid, null);
});

test('an offer priced in money is compared through the pack', () => {
  const r = evaluateOffer({ rows: [row('A', 10, 30)], price: { money: 9, currency: 'EUR' }, pack: pack('p', 100, 2) });
  assert.equal(r.status, 'ok');
  near(r.totalMoney, 6);
  near(r.differencePct, -50);
  near(r.moneyPerMoneyPaid, 6 / 9);
  near(r.gemsPerMoneyPaid, 300 / 9);
  assert.equal(r.gemsPerGemPaid, null);
});

test('mixed currencies are reported, not compared', () => {
  const r = evaluateOffer({ rows: [row('A', 10, 30)], price: { money: 9, currency: 'USD' }, pack: pack('p', 100, 2) });
  assert.equal(r.status, 'currency-mismatch');
  assert.equal(r.differencePct, null);
  assert.equal(r.moneyPerMoneyPaid, null);
  near(r.totalMoney, 6);
  assert.equal(r.moneyCurrency, 'EUR');
  near(r.gemsPerMoneyPaid, 300 / 9);
});

test('a money price without a pack asks for one', () => {
  const r = evaluateOffer({ rows: [row('A', 1, 30)], price: { money: 9, currency: 'EUR' }, pack: null });
  assert.equal(r.status, 'no-pack');
  assert.equal(r.differencePct, null);
});

test('unvalued items are listed and make the total a minimum', () => {
  const r = evaluateOffer({ rows: [row('A', 2, 50), row('B', 3, null), row('C', null, 5)], price: { gems: 80 }, pack: null });
  assert.equal(r.totalGems, 100);
  assert.equal(r.isMinimum, true);
  assert.deepEqual(r.unvalued.map((x) => x.name), ['B']);
  assert.deepEqual(r.noQuantity.map((x) => x.name), ['C']);
  assert.deepEqual(r.breakdown.map((x) => x.name), ['A']);
  near(r.differencePct, 20);
});

test('when nothing is valued the total is unknown, not 0', () => {
  const r = evaluateOffer({ rows: [row('A', 2, null), row('B', 1, 40, false)], price: { gems: 80 }, pack: null });
  assert.equal(r.status, 'not-valued');
  assert.equal(r.totalGems, null);
  assert.equal(r.gemsPerGemPaid, null);
  assert.equal(evaluateOffer({ rows: [], price: null, pack: null }).status, 'empty');
});

test('a value of 0 is a value, unlike a missing one', () => {
  const r = evaluateOffer({ rows: [row('A', 2, 0), row('B', 1, 40)], price: { gems: 40 }, pack: null });
  assert.equal(r.isMinimum, false);
  assert.equal(r.breakdown.length, 2);
  near(r.differencePct, 0);
});

test('excluded rows count for nothing and do not make the result a minimum', () => {
  const r = evaluateOffer({ rows: [row('A', 2, 50), row('B', 1, 900, false), row('C', 1, null, false)], price: { gems: 200 }, pack: null });
  assert.equal(r.totalGems, 100);
  assert.equal(r.isMinimum, false);
  assert.deepEqual(r.excluded.map((x) => x.name), ['B', 'C']);
  near(r.differencePct, -100);

  const none = evaluateOffer({ rows: [row('A', 2, 50, false)], price: { gems: 200 }, pack: null });
  assert.equal(none.totalGems, 0);
  assert.equal(none.status, 'zero-value');
  assert.equal(none.differencePct, null);
});

test('a zero price gives no ratio and no percentage', () => {
  for (const price of [{ gems: 0 }, { money: 0, currency: 'EUR' }]) {
    const r = evaluateOffer({ rows: [row('A', 2, 50)], price, pack: pack('p', 100, 2) });
    assert.equal(r.status, 'free');
    assert.equal(r.totalGems, 100);
    for (const key of ['differencePct', 'gemsPerGemPaid', 'gemsPerMoneyPaid', 'moneyPerMoneyPaid']) assert.equal(r[key], null);
  }
});

test('the breakdown is sorted by value and its shares add up to 1', () => {
  const r = evaluateOffer({ rows: [row('A', 1, 10), row('B', 5, 10), row('C', 2, 20)], price: null, pack: pack('p', 100, 2) });
  assert.equal(r.status, 'no-price');
  assert.deepEqual(r.breakdown.map((x) => x.name), ['B', 'C', 'A']);
  near(r.breakdown.reduce((sum, x) => sum + x.share, 0), 1);
  near(r.breakdown[0].money, 1);
});

test('typed numbers: point or comma, and no guessing', () => {
  const good = { '12': 12, '9.99': 9.99, '9,99': 9.99, '0,125': 0.125, '.5': 0.5, '12.': 12, '1 250': 1250, '1,234.5': 1234.5, '1.234,5': 1234.5, '1,234,567': 1234567 };
  for (const [text, value] of Object.entries(good)) assert.deepEqual(parseAmount(text), { value, error: '' }, text);
  assert.deepEqual(parseAmount('  '), { value: null, error: '' });
  for (const text of ['abc', '-3', '1e5', '.', '1.2.3', '12,34.5', '1,234.5.6']) {
    assert.equal(parseAmount(text).value, null, text);
    assert.ok(parseAmount(text).error, text);
  }
  assert.match(parseAmount('1,250').error, /1250.*1\.2500/);
  assert.equal(parseAmount('1.2500').value, 1.25);
  for (const n of [0, 5, 0.125, 1.667, 1250, 12.5]) assert.equal(parseAmount(toInputText(n)).value, n);
});

test('bad file entries never become numbers', () => {
  const data = normaliseData({
    gemPacks: [pack('ok', 100, 2, 'eur'), pack('noprice', 100, null), null],
    items: [{ id: 'a', name: 'A', gemsPerUnit: '5' }, { id: 'b', gemsPerUnit: 0 }, { name: 'no id' }],
    offers: [{ id: 'o', price: { money: 3 }, contents: [{ item: 'a', qty: null }] }],
  });
  assert.deepEqual(data.gemPacks.map((p) => [p.id, p.currency]), [['ok', 'EUR']]);
  assert.deepEqual(data.items.map((i) => [i.id, i.name, i.gemsPerUnit]), [['a', 'A', null], ['b', 'b', 0]]);
  assert.equal(data.offers[0].price, null);
  assert.equal(data.offers[0].contents[0].qty, null);
  assert.deepEqual(normaliseData('nonsense'), { updated: '', checked: '', country: '', gemPacks: [], items: [], offers: [] });
});

test('saved values survive, and move to the file item of the same name', () => {
  const items = [{ id: 'a', name: 'Item A' }, { id: 'b', name: 'Item B' }];
  const restored = restoreValues([
    { id: 'name:item a', name: 'item a', gems: 7 },
    { id: 'name:item b', name: 'item b', gems: 1 },
    { id: 'b', name: 'Item B', gems: 9 },
    { id: 'name:other', name: 'Other', gems: 3 },
    { id: 'a2', name: 'broken', gems: 'x' },
  ], items);
  assert.deepEqual([...restored].map(([id, v]) => [id, v.gems]), [['a', 7], ['b', 9], ['name:other', 3]]);
  assert.equal(restoreValues('nonsense', items).size, 0);
});

test('every offer in data/offers.json refers to a known item and every number has a source and a date', async () => {
  const file = JSON.parse(await readFile(new URL('../data/offers.json', import.meta.url), 'utf8'));
  const ids = new Set(file.items.map((i) => i.id));
  for (const offer of file.offers) for (const { item } of offer.contents) assert.ok(ids.has(item), `${offer.id}: unknown item ${item}`);
  for (const entry of [...file.gemPacks, ...file.items.filter((i) => i.gemsPerUnit !== null), ...file.offers]) {
    assert.ok(entry.source && entry.asOf, `${entry.id} needs source and asOf`);
  }
  assert.equal(normaliseData(file).gemPacks.length, file.gemPacks.length, 'a gem pack has no usable gems, price or currency');
});

test('limits and dates are put in words, and ended offers are recognised', () => {
  const now = new Date('2026-12-25T12:00Z');
  assert.equal(termsText({ limit: 1, from: '2026-12-01T00:00Z', to: '2026-12-31T23:59Z' }, now), 'Can be bought once. Until 2026-12-31 (UTC).');
  assert.equal(termsText({ limit: 3, from: '2027-01-01T00:00Z', to: '' }, now), 'Can be bought 3 times. From 2027-01-01 (UTC).');
  assert.equal(termsText({ limit: null, from: '', to: '' }, now), '');
  assert.equal(hasEnded({ to: '2026-12-25T11:59Z' }, now), true);
  assert.equal(hasEnded({ to: '2026-12-31T23:59Z' }, now), false);
  assert.equal(hasEnded({ to: '' }, now), false);
  assert.equal(hasStarted({ from: '2026-12-26T00:00Z' }, now), false);
  assert.equal(hasStarted({ from: '' }, now), true);
  assert.equal(daysSince('2026-12-21', now), 4);
  assert.equal(daysSince('', now), null);
});

test('a typed price is kept until the file has a new price', () => {
  const offers = [{ id: 'a', price: { money: 9.99, currency: 'USD' } }];
  const saved = [{ id: 'a', was: { money: 9.99, currency: 'USD' }, price: { money: 11.99, currency: 'EUR' } }];
  assert.deepEqual([...restorePrices(saved, offers)], [['a', { money: 11.99, currency: 'EUR' }]]);
  assert.equal(restorePrices(saved, [{ id: 'a', price: { money: 7.99, currency: 'USD' } }]).size, 0);
  for (const bad of ['x', [null], [{ id: 'b' }], [{ ...saved[0], price: { money: 'x', currency: 'EUR' } }]]) assert.equal(restorePrices(bad, offers).size, 0);
});
