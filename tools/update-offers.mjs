// Rebuilds data/offers.json from the web store.
// Usage: node update-offers.mjs [--from <saved store page.html>] [--from-ja <saved Japanese page.html>] [--as-of <YYYY-MM-DD>] 
//                               [--accept-large-changes] [--dry-run] [--notice-only]
// --notice-only is for after a failed update: it keeps the old offers and only notes since when the store has new ones.
// Exit code: 0 all fine, 1 nothing written, 2 written but something in the "Check:" lines needs a look.
// The day is today (UTC) unless --as-of says when a saved page was read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { STORE_URL, STORE_URL_JA, StoreError, buildOffers, checkCurrency, compareOffers, findSuspicious, keepJapaneseNames, newOffersSince, readCatalog, readJapaneseNames, readNextData, sameOffers } from './store-offers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'data/offers.json');
const PREVIOUS = path.join(root, 'data/offers.previous.json');
const VALUES = path.join(root, 'data/item-values.json');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

async function fetchPage(url) {
  const response = await fetch(url, {
    headers: { 'user-agent': 'mhn-helper (daily price check)' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new StoreError(`the store answered ${response.status}`);
  return response.text();
}

/** Names only. A problem here must not hold back the prices, so it only prints a note. */
async function japaneseNames(args) {
  if (args.from && !args['from-ja']) return {};
  try {
    const html = args['from-ja'] ? fs.readFileSync(args['from-ja'], 'utf8') : await fetchPage(STORE_URL_JA);
    return readJapaneseNames(readNextData(html));
  } catch (error) {
    console.log(`Note: the Japanese names could not be read (${error.message}). The old ones were kept.`);
    return {};
  }
}

/** Written beside the target and renamed, so a crash never leaves half a file. */
function write(file, text) {
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

/** One record per line keeps the daily diff readable. */
function serialise({ gemPacks, items, offers, ...head }) {
  const list = (records) => (records.length ? `[\n${records.map((r) => `  ${JSON.stringify(r)}`).join(',\n')}\n ]` : '[]');
  const lines = Object.entries(head).map(([key, value]) => ` ${JSON.stringify(key)}: ${JSON.stringify(value)}`);
  for (const [key, records] of Object.entries({ gemPacks, items, offers })) lines.push(` "${key}": ${list(records)}`);
  return `{\n${lines.join(',\n')}\n}\n`;
}

const money = (o) => `${o.amount} ${o.currency}`;

async function main() {
  const { values: args } = parseArgs({
    options: {
      from: { type: 'string' }, 'from-ja': { type: 'string' }, 'as-of': { type: 'string' },
      'accept-large-changes': { type: 'boolean' }, 'dry-run': { type: 'boolean' }, 'notice-only': { type: 'boolean' },
    },
  });
  const asOf = args['as-of'] ?? new Date().toISOString().slice(0, 10);
  const day = new Date(`${asOf}T00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== asOf) throw new StoreError('--as-of needs a date like 2026-12-25');

  const nextData = readNextData(args.from ? fs.readFileSync(args.from, 'utf8') : await fetchPage(STORE_URL));
  const { newSince, ...old } = readJson(OUT);   // newSince goes away with every successful update
  if (args['notice-only']) {
    const since = newOffersSince(nextData, { ...old, newSince }, args['as-of'] ? day : new Date());
    if (since && since !== newSince && !args['dry-run']) write(OUT, serialise({ newSince: since, ...old }));
    return console.log(since ? `New offers since ${since}.` : 'No new offers.');
  }

  const catalog = readCatalog(nextData);
  const namesJa = await japaneseNames(args);
  const { data, warnings } = buildOffers(catalog, readJson(VALUES), asOf, namesJa);
  for (const warning of warnings) console.log(`Check: ${warning}`);

  keepJapaneseNames(data, old);
  checkCurrency(old, data);
  if (warnings.length) process.exitCode = 2;
  if (sameOffers(old, data)) {
    // Only the day of the check moves on; the previous version stays what it was.
    if (!args['dry-run'] && (newSince || old.checked !== asOf)) write(OUT, serialise({ ...old, checked: asOf }));
    return console.log('No changes.');
  }

  const diff = compareOffers(old, data);
  for (const o of diff.added) console.log(`New: ${o.name}, ${money(o)}`);
  for (const o of diff.removed) console.log(`Gone: ${o.name}, ${money(o)}`);
  for (const o of diff.changed) console.log(`Price: ${o.name}, ${money(o.from)} -> ${money(o.to)}`);
  for (const o of diff.termsChanged) console.log(`Contents or terms: ${o.name}, ${JSON.stringify(o.from)} -> ${JSON.stringify(o.to)}`);
  const known = new Set(old.items.map((i) => i.id));
  for (const i of data.items) if (i.gemsPerUnit === null && !known.has(i.id)) console.log(`New item without a value: ${i.name}`);
  const suspicious = findSuspicious(diff, asOf);
  if (suspicious.length && !args['accept-large-changes']) {
    throw new StoreError(`${suspicious.join('; ')}. Check the store by hand; if it is right, run again with --accept-large-changes`);
  }
  const unvalued = data.items.filter((i) => i.gemsPerUnit === null).length;
  const summary = `${data.offers.length} offers, ${data.gemPacks.length} gem packs, ${unvalued} items without a value.`;
  if (args['dry-run']) return console.log(`Dry run, nothing written: ${summary}`);

  if (old.offers.length || old.gemPacks.length) write(PREVIOUS, serialise(old));
  write(OUT, serialise(data));
  console.log(`Updated: ${summary}`);
}

main().catch((error) => {
  console.error(`Offers NOT updated: ${error instanceof StoreError ? error.message : error.stack}`);
  if (error.message === 'fetch failed') console.error(`Reason: ${error.cause?.message}. Behind an HTTPS proxy, set NODE_USE_ENV_PROXY=1.`);
  process.exitCode = 1;
});
