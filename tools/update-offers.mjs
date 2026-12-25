// Rebuilds data/offers.json from the web store.
// Usage: node update-offers.mjs [--from <saved store page.html>] [--as-of <YYYY-MM-DD>] 
//                               [--accept-price-changes] [--dry-run]
// The day is today (UTC) unless --as-of says when a saved page was read.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { STORE_URL, StoreError, buildOffers, compareOffers, readCatalog, readNextData, sameOffers } from './store-offers.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(root, 'data/offers.json');
const PREVIOUS = path.join(root, 'data/offers.previous.json');
const VALUES = path.join(root, 'data/item-values.json');
const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

async function fetchPage() {
  const response = await fetch(STORE_URL, {
    headers: { 'user-agent': 'mhn-helper (daily price check)' },
    signal: AbortSignal.timeout(60_000),
  });
  if (!response.ok) throw new StoreError(`the store answered ${response.status}`);
  return response.text();
}

/** Written beside the target and renamed, so a crash never leaves half a file. */
function write(file, text) {
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

const money = (o) => `${o.amount} ${o.currency}`;

async function main() {
  const { values: args } = parseArgs({
    options: {
      from: { type: 'string' }, 'as-of': { type: 'string' },
      'accept-price-changes': { type: 'boolean' }, 'dry-run': { type: 'boolean' },
    },
  });
  const asOf = args['as-of'] ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d\d-\d\d$/.test(asOf)) throw new StoreError('--as-of needs a date like 2026-12-25');

  const catalog = readCatalog(readNextData(args.from ? fs.readFileSync(args.from, 'utf8') : await fetchPage()));
  const { data, warnings } = buildOffers(catalog, readJson(VALUES), asOf);
  for (const warning of warnings) console.log(`Check: ${warning}`);

  const oldText = fs.readFileSync(OUT, 'utf8');
  const old = JSON.parse(oldText);
  if (sameOffers(old, data)) return console.log('No changes.');

  const diff = compareOffers(old, data);
  for (const o of diff.added) console.log(`New: ${o.name}, ${money(o)}`);
  for (const o of diff.removed) console.log(`Gone: ${o.name}, ${money(o)}`);
  for (const o of diff.changed) console.log(`Price: ${o.name}, ${money(o.from)} -> ${money(o.to)}`);
  if (diff.mostChanged && !args['accept-price-changes']) {
    throw new StoreError(`${diff.changed.length} of ${diff.kept} known prices changed at once. Check the store by hand; if they are right, run again with --accept-price-changes`);
  }
  const unvalued = data.items.filter((i) => i.gemsPerUnit === null).length;
  const summary = `${data.offers.length} offers, ${data.gemPacks.length} gem packs, ${unvalued} items without a value.`;
  if (args['dry-run']) return console.log(`Dry run, nothing written: ${summary}`);

  if (old.offers.length || old.gemPacks.length) write(PREVIOUS, oldText);
  write(OUT, `${JSON.stringify(data, null, 1)}\n`);
  console.log(`Updated: ${summary}`);
}

main().catch((error) => {
  console.error(`Offers NOT updated: ${error instanceof StoreError ? error.message : error.stack}`);
  if (error.message === 'fetch failed') console.error(`Reason: ${error.cause?.message}. Behind an HTTPS proxy, set NODE_USE_ENV_PROXY=1.`);
  process.exitCode = 1;
});
