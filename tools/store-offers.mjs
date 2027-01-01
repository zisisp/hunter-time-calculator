import { isDeepStrictEqual } from 'node:util';

/* Turns the web store's page into data/offers.json content. No network or disk access here,
 * so every step can be tested on saved text; update-offers.mjs does the fetching and writing.
 *
 * Every function throws a StoreError rather than guess at a price.
 */

export class StoreError extends Error {}
const stop = (message) => { throw new StoreError(message); };

export const STORE_URL = 'https://store.monsterhunternow.com/';
export const STORE_URL_JA = 'https://store.monsterhunternow.com/ja';
const GEM_ITEM = 'SKU_BUNDLE_GEM';
/** Prize wheel rewards. They carry a price but nobody can buy them. */
/** What a pass gives over its 30 days is only written out in its description. */
const PASS_GEMS = /total of ([\d,]+) Gems can be obtained\. You will receive ([\d,]+) Gems immediately/i;
const NOT_FOR_SALE = new Set(['HIDDEN']);
const FOR_SALE = new Set(['PASSES', 'GEM', 'LIMITED_TIME', 'BUNDLE_PACKS', 'PREMIUM_QUESTS', 'MATERIALS']);
export const MIN_OFFERS = 10;

/* ----- 1. page -> entries ----- */

/** The JSON that the store embeds in its page. */
export function readNextData(html) {
  const match = /<script\b[^>]*\bid="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!match) stop('the page has no __NEXT_DATA__ block; the store layout has changed');
  try {
    return JSON.parse(match[1]);
  } catch (error) {
    return stop(`the __NEXT_DATA__ block is not valid JSON (${error.message})`);
  }
}

/** Looks up a text whose key and whose parent keys may contain dots themselves. Longest match first. */
export function lookUpText(texts, key) {
  if (typeof texts === 'string') return key === '' ? texts : null;
  if (!texts || typeof texts !== 'object' || !key) return null;
  const parts = key.split('.');
  for (let n = parts.length; n > 0; n--) {
    const head = parts.slice(0, n).join('.');
    if (!Object.hasOwn(texts, head)) continue;
    const found = lookUpText(texts[head], parts.slice(n).join('.'));
    if (found !== null) return found;
  }
  return null;
}

/** 0 and a missing time both mean "no date". */
function readTime(ms, where) {
  if (ms === undefined || ms === null || Number(ms) === 0) return null;
  const date = new Date(Number(ms));
  if (Number.isNaN(date.getTime())) stop(`${where} has an unreadable date: ${ms}`);
  return date.toISOString().slice(0, 16) + 'Z';
}

/** metadata is either an object or a list of {key, value}. */
function readMetadata(metadata, key) {
  if (Array.isArray(metadata)) return metadata.find((m) => m?.key === key)?.value ?? null;
  return metadata?.[key] ?? null;
}

function readPrice(item) {
  const prices = item.price;
  if (!Array.isArray(prices) || prices.length === 0) stop(`${item.skuId} has no price`);
  if (prices.length > 1) stop(`${item.skuId} has ${prices.length} prices and it is unclear which one applies`);
  const amount = Number(prices[0].priceE6) / 1e6;
  const { currency } = prices[0];
  if (!(amount > 0) || !Number.isFinite(amount)) stop(`${item.skuId} has a missing or zero price`);
  if (!/^[A-Z]{3}$/.test(currency)) stop(`${item.skuId} has no readable currency`);
  const discountPercent = Number(prices[0].priceMetaData?.discountPercentage) || 0;
  return { amount, currency, ...(discountPercent ? { discountPercent } : {}) };
}

function readQuantity(value, where) {
  const n = Number(value);
  if (value === null || value === undefined || value === '' || !Number.isFinite(n) || n < 0) stop(`${where} has an unreadable quantity: ${value}`);
  return n;
}

/** The text that says how many gems a pass gives, or null for anything else. */
function readPassText(item, texts) {
  const details = (item.subscriptionContentCategories ?? []).flatMap((c) => c.contents ?? []);
  const found = details.map((d) => lookUpText(texts, d.localizationNameKey)).find((t) => t && PASS_GEMS.test(t));
  return found ?? null;
}

/** The fields of a protobuf message as [number, value]: numbers, or bytes for text and nested messages. */
function readFields(bytes) {
  const fields = [];
  let at = 0;
  const number = () => {
    let n = 0;
    for (let scale = 1; ; scale *= 128) {
      if (at >= bytes.length || scale > 2 ** 49) throw new RangeError('broken number');
      const byte = bytes[at++];
      n += (byte & 127) * scale;
      if (byte < 128) return n;
    }
  };
  while (at < bytes.length) {
    const key = number();
    if ((key & 7) === 0) fields.push([key >> 3, number()]);
    else if ((key & 7) === 2) {
      const length = number();
      if (at + length > bytes.length) throw new RangeError('broken length');
      fields.push([key >> 3, bytes.subarray(at, at += length)]);
    } else throw new RangeError('unknown field type');
  }
  return fields;
}

/**
 * What a premium quest gives in total, as [{id, qty, rarity}]. The store keeps it as protobuf bytes in gameValues:
 * field 1 is one reward, with its id in 1, the quantity in 2 and, for a material, the rarity in 3.
 * Null when it cannot be read: a quest without its rewards is still an offer with a price.
 */
export function readRewards(item) {
  try {
    const rewards = readFields(Uint8Array.from(item.gameValues.data)).filter(([field]) => field === 1).map(([, bytes]) => {
      const reward = Object.fromEntries(readFields(bytes));
      return { id: new TextDecoder('utf-8', { fatal: true }).decode(reward[1]), qty: reward[2], ...(reward[3] ? { rarity: reward[3] } : {}) };
    });
    const good = rewards.some((r) => r.rarity) && rewards.every((r) => /^\w+$/.test(r.id) && Number.isInteger(r.qty) && r.qty > 0);
    return good ? rewards : null;
  } catch {
    return null;
  }
}

const firstPurchaseTag = (currency) => currency.contentTags?.find((t) => t.key === 'CURRENCY_TYPE_GEM_FIRST_PURCHASE_BONUS')?.value ?? 0;

/** The catalogue as a flat list, in the same form as docs/research/store-2026-12-25.json. */
export function readCatalog(nextData) {
  const page = nextData?.props?.pageProps;
  const categories = page?.catalog?.webstoreCategories;
  if (!Array.isArray(categories)) stop('catalog.webstoreCategories is missing; the store layout has changed');
  const texts = page._nextI18Next?.initialI18nStore?.en?.common;
  if (!texts) stop('the English texts are missing; the store layout has changed');

  const offers = [];
  for (const { category, items } of categories) {
    if (!category || !Array.isArray(items)) stop('a store category has no name or no items; the store layout has changed');
    if (NOT_FOR_SALE.has(category)) continue;
    if (!FOR_SALE.has(category)) stop(`unknown store category ${category}. Check in the store whether its items are for sale, then add it to FOR_SALE or NOT_FOR_SALE`);
    for (const item of items) {
      const sku = item.skuId;
      if (!sku) stop(`an item in ${category} has no skuId`);
      const limit = readMetadata(item.metadata, 'FRONTEND_PURCHASE_LIMIT');
      offers.push({
        sku,
        category,
        name: lookUpText(texts, item.localizationNameKey)?.trim() || stop(`${sku} has no English name`),
        price: [readPrice(item)],
        gems: (item.bundledCurrency ?? []).map((c) => ({
          qty: c.currency === 'CURRENCY_TYPE_GEM' ? readQuantity(c.quantity, sku) : stop(`${sku} contains ${c.currency}, which is not gems`),
          bonusIncluded: readQuantity(c.webstoreBonus ?? 0, sku),
          firstPurchaseIncluded: readQuantity(firstPurchaseTag(c), sku),
        })),
        contents: (item.bundledItem ?? []).map((c) => ({
          id: c.itemId,
          name: lookUpText(texts, `sku.name.${c.itemId}`)?.trim() || stop(`${c.itemId} in ${sku} has no English name`),
          qty: readQuantity(c.quantity, sku) || stop(`${sku} contains 0 of ${c.itemId}`),
        })),
        passText: readPassText(item, texts),
        ...(category === 'PREMIUM_QUESTS' ? { rewards: readRewards(item)?.map((r) => ({ ...r, name: lookUpText(texts, `item.name.${r.id}`)?.trim() || null })) ?? null } : {}),
        limit: limit === null ? null : String(limit),
        from: readTime(item.webstoreLimitInfo?.startTimeMs, sku),
        to: readTime(item.webstoreLimitInfo?.endTimeMs, sku),
      });
    }
  }
  return { source: STORE_URL, country: page.userCountryByIp ?? null, offers };
}

/** Japanese names from the store's own Japanese page, by offer sku and by item id. Names that are missing are left out. */
export function readJapaneseNames(nextData) {
  const page = nextData?.props?.pageProps;
  const texts = page?._nextI18Next?.initialI18nStore?.ja?.common;
  const categories = page?.catalog?.webstoreCategories;
  if (!texts || !Array.isArray(categories)) stop('the Japanese page has no Japanese texts');
  const names = {};
  const add = (id, key) => {
    const name = lookUpText(texts, key)?.replace(/\s+/g, ' ').replace(/ (?=[:：])/g, '').trim();   // the store has stray spaces
    if (name) names[id] = name;
  };
  for (const item of categories.flatMap((c) => c.items ?? [])) {
    add(item.skuId, item.localizationNameKey);
    for (const { itemId } of item.bundledItem ?? []) add(itemId, `sku.name.${itemId}`);
    for (const { id } of readRewards(item) ?? []) add(id, `item.name.${id}`);
  }
  return names;
}

/** The Japanese names in an earlier file, for a day on which the Japanese page cannot be read. */
export function keepJapaneseNames(data, old) {
  for (const key of ['gemPacks', 'items', 'offers']) {
    const names = new Map((old[key] ?? []).map((r) => [r.id, r.nameJa]));
    for (const record of data[key]) if (!record.nameJa && names.get(record.id)) record.nameJa = names.get(record.id);
  }
  const rewards = (file) => (file.offers ?? []).flatMap((o) => o.rewards ?? []);
  const names = new Map(rewards(old).map((r) => [r.id, r.nameJa]));
  for (const reward of rewards(data)) if (!reward.nameJa && names.get(reward.id)) reward.nameJa = names.get(reward.id);
}

/* ----- 2. entries -> offers.json ----- */

const itemId = (sku) => sku.replace(/^SKU_/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-');

/**
 * catalog:   what readCatalog returns
 * itemFile:  data/item-values.json
 * asOf:      the day the store was read, YYYY-MM-DD
 * namesJa:   what readJapaneseNames returns
 * Returns the new file and a list of things a person should look at.
 */
export function buildOffers(catalog, itemFile, asOf, namesJa = {}) {
  const inJapanese = (sku) => (namesJa[sku] ? { nameJa: namesJa[sku] } : {});
  const forSale = catalog.offers.filter((o) => !NOT_FOR_SALE.has(o.category));
  const warnings = [];
  const source = catalog.source;
  const bySku = new Map(itemFile.items.flatMap((i) => Object.entries(i.skus ?? {}).map(([sku, name]) => [sku, { id: i.id, name }])));
  const items = new Map(itemFile.items.map(({ skus, ...item }) => [item.id, item]));
  const handWritten = new Set(items.keys());

  /** The id for something the store sells. Items without a known value are added as "not valued". */
  function useItem({ id: sku, name }) {
    const known = bySku.get(sku);
    if (known?.name === name) return known.id;
    if (known) warnings.push(`${sku} is now called "${name}", not "${known.name}". Left without a value.`);
    // A made-up id must never pick up the value of a hand-written item.
    const id = handWritten.has(itemId(sku)) ? `store-${itemId(sku)}` : itemId(sku);
    if (!items.has(id)) items.set(id, { id, name, ...inJapanese(sku), gemsPerUnit: null, source, asOf });
    return id;
  }

  const gemPacks = [];
  const offers = [];
  for (const entry of forSale) {
    const [{ amount, currency, discountPercent }] = entry.price;
    if (discountPercent) warnings.push(`${entry.sku} says ${discountPercent}% off. Check that ${amount} ${currency} is what the store charges.`);
    const limit = Number(entry.limit) > 0 ? Number(entry.limit) : null;
    const terms = {
      ...(limit ? { limit } : {}),
      ...(entry.from ? { from: entry.from } : {}),
      ...(entry.to ? { to: entry.to } : {}),
      source,
      asOf,
    };

    if (entry.contents.length === 0) {
      if (entry.gems.length !== 1) stop(`${entry.sku} lists no contents`);
      const [{ qty, bonusIncluded, firstPurchaseIncluded }] = entry.gems;
      if (!(qty > bonusIncluded)) stop(`${entry.sku} has ${qty} gems of which ${bonusIncluded} are a bonus`);
      gemPacks.push({ id: entry.sku, name: entry.name, ...inJapanese(entry.sku), gems: qty - bonusIncluded, bonus: bonusIncluded, price: amount, currency, where: 'web',
        ...(firstPurchaseIncluded ? { firstPurchaseGems: firstPurchaseIncluded } : {}), ...terms });
      continue;
    }

    const contents = new Map();
    for (const content of entry.contents) {
      const id = useItem(content);
      contents.set(id, (contents.get(id) ?? 0) + content.qty);
    }
    let dailyGems = 0;
    if (entry.gems.length) {
      // A pass: the gems paid at once, the daily gems (only in the text), and web store bonus gems (a normal content).
      const gemId = bySku.get(GEM_ITEM)?.id ?? stop(`${GEM_ITEM} is missing from item-values.json`);
      const [total, atOnce] = (PASS_GEMS.exec(entry.passText ?? '') ?? []).slice(1).map((n) => Number(n.replaceAll(',', '')));
      if (total && entry.gems.length === 1 && atOnce === entry.gems[0].qty) {
        contents.set(gemId, (contents.get(gemId) ?? 0) + total);
        dailyGems = total - atOnce;
      } else {
        contents.set(gemId, null);
        warnings.push(`${entry.sku}: the pass text no longer matches its gems, so the total is left blank.`);
      }
    }
    let rewards = {};
    if (entry.category === 'PREMIUM_QUESTS' && entry.rewards !== undefined) {
      if (entry.rewards?.every((r) => r.name)) rewards = { rewards: entry.rewards.map(({ id, name, qty, rarity }) => ({ id, name, ...inJapanese(id), qty, ...(rarity ? { rarity } : {}) })) };
      else warnings.push(`${entry.sku}: what the quest gives can no longer be read, so it is left out.`);
    }
    offers.push({
      id: entry.sku, name: entry.name, ...inJapanese(entry.sku), category: entry.category, price: { money: amount, currency },
      contents: [...contents].map(([item, qty]) => ({ item, qty })), ...(dailyGems ? { dailyGems } : {}), ...rewards, ...terms,
    });
  }

  const data = { updated: asOf, checked: asOf, country: catalog.country, gemPacks, items: [...items.values()], offers };
  checkOffers(data);
  return { data, warnings };
}

export function checkOffers({ gemPacks, offers }) {
  const all = [...gemPacks, ...offers];
  if (all.length < MIN_OFFERS) stop(`only ${all.length} offers for sale; expected at least ${MIN_OFFERS}`);
  const ids = new Set(all.map((o) => o.id));
  if (ids.size !== all.length) stop('two offers have the same sku');
  const currencies = new Set(all.map((o) => o.currency ?? o.price.currency));
  if (currencies.size > 1) stop(`prices came in more than one currency: ${[...currencies].join(', ')}`);
}

/**
 * For a day on which the offers could not be updated: the day since when the store sells something the old file does
 * not have, or null. Needs only the ids, so it still works when something else on the page cannot be read.
 */
export function newOffersSince(nextData, old, now = new Date()) {
  const categories = nextData?.props?.pageProps?.catalog?.webstoreCategories;
  if (!Array.isArray(categories)) return null;
  const known = new Set([...old.gemPacks, ...old.offers].map((o) => o.id));
  const today = now.toISOString().slice(0, 10);
  const days = old.newSince ? [old.newSince] : [];
  let found = false;
  for (const item of categories.filter((c) => !NOT_FOR_SALE.has(c?.category)).flatMap((c) => c?.items ?? [])) {
    const start = new Date(Number(item?.webstoreLimitInfo?.startTimeMs) || 0);
    if (!item?.skuId || known.has(item.skuId) || Number.isNaN(start.getTime()) || start > now) continue;
    found = true;
    const day = start.toISOString().slice(0, 10);
    days.push(day >= old.checked ? day : today);   // an older start date says nothing about when it appeared
  }
  return found ? days.sort()[0] : null;
}

/* ----- 3. old file against new ----- */

const DATES = new Set(['asOf', 'updated', 'checked']);
const undated = (key, value) => (DATES.has(key) ? undefined : value);
const byId = (list) => [...list].sort((a, b) => (a.id < b.id ? -1 : 1));
/** The order in the store and the day of reading do not count as changes. */
const comparable = (data) => JSON.parse(JSON.stringify({ ...data, gemPacks: byId(data.gemPacks), items: byId(data.items), offers: byId(data.offers) }, undated));
export const sameOffers = (a, b) => isDeepStrictEqual(comparable(a), comparable(b));

function prices(data) {
  return new Map([
    ...data.gemPacks.map((p) => [p.id, { name: p.name, amount: p.price, currency: p.currency, to: p.to, terms: [p.gems, p.bonus, p.limit, p.from, p.to] }]),
    ...data.offers.map((o) => [o.id, { name: o.name, amount: o.price?.money, currency: o.price?.currency, to: o.to, terms: [o.contents, o.limit, o.from, o.to] }]),
  ]);
}

export function compareOffers(before, after) {
  const old = prices(before);
  const now = prices(after);
  const added = [...now].filter(([id]) => !old.has(id)).map(([, o]) => o);
  const removed = [...old].filter(([id]) => !now.has(id)).map(([, o]) => o);
  const kept = [...now].filter(([id]) => old.has(id));
  const changed = kept
    .filter(([id, o]) => o.amount !== old.get(id).amount || o.currency !== old.get(id).currency)
    .map(([id, o]) => ({ name: o.name, from: old.get(id), to: o }));
  const termsChanged = kept.filter(([id, o]) => JSON.stringify(o.terms) !== JSON.stringify(old.get(id).terms))
    .map(([id, o]) => ({ name: o.name, from: old.get(id).terms, to: o.terms }));
  const valueNow = new Map(after.items.map((i) => [i.id, i.gemsPerUnit]));
  const valueLost = before.items.filter((i) => i.gemsPerUnit !== null && (valueNow.get(i.id) ?? null) === null).map((i) => i.name);
  return { added, removed, changed, termsChanged, valueLost, kept: kept.length, before: old.size };
}

const MAX_PRICE_FACTOR = 5;

/** Reasons not to trust a change without a person or agent looking at the store. Empty when it looks normal. */
export function findSuspicious(diff, day) {
  const reasons = [];
  const most = (n) => n > 1 && n > diff.kept / 2;
  if (most(diff.changed.length)) reasons.push(`${diff.changed.length} of ${diff.kept} known prices changed at once`);
  if (most(diff.termsChanged.length)) reasons.push(`the contents or terms of ${diff.termsChanged.length} of ${diff.kept} known offers changed at once`);
  const early = diff.removed.filter((o) => !o.to || o.to.slice(0, 10) > day);
  if (early.length > 1 && early.length > diff.before / 2) reasons.push(`${early.length} of ${diff.before} offers disappeared before their end date`);
  for (const { name, from, to } of diff.changed) {
    if (Math.max(from.amount / to.amount, to.amount / from.amount) > MAX_PRICE_FACTOR) reasons.push(`${name} went from ${from.amount} to ${to.amount}`);
  }
  if (diff.valueLost.length > 0) reasons.push(`items lost their known value: ${diff.valueLost.join(', ')}`);
  return reasons;
}

/** Another currency means that the store saw another country. That is never a price change. */
export function checkCurrency(before, after) {
  const currency = (data) => prices(data).values().next().value?.currency;
  const [old, now] = [currency(before), currency(after)];
  if (old && old !== now) stop(`prices came in ${now} instead of ${old}: the store now sees this computer in ${after.country ?? 'another country'}. Run it from the usual place`);
}
