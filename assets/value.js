/* Offer value page.
 *
 * The first half is plain arithmetic with no page access, tested by
 * tools/value.test.mjs. The second half wires it to value.html.
 *
 * Text from data/offers.json or typed by the person only ever reaches the page
 * through textContent, input values or a checked http(s) link.
 */

/* ------------------------------------------------------------------ */
/* Arithmetic                                                          */
/* ------------------------------------------------------------------ */

const isAmount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

/** One digit group followed by exactly three digits: "1,250" is 1250 to some people and 1.25 to others. */
const AMBIGUOUS = /^[1-9]\d{0,2}[.,]\d{3}$/;

/**
 * Reads a typed number. Accepts a decimal point or a decimal comma and refuses
 * to guess when the text could mean two different amounts.
 * @returns {{value: number|null, error: string}} value is null for an empty box
 */
export function parseAmount(text) {
  const s = String(text ?? '').replace(/\s/g, '');
  if (s === '') return { value: null, error: '' };

  const bad = { value: null, error: 'Type a number, 0 or more.' };
  if (!/^[\d.,]*\d[\d.,]*$/.test(s)) return bad;

  const separators = s.match(/[.,]/g) || [];
  const last = separators[separators.length - 1];
  const mixed = separators.some((c) => c !== last);
  let plain;

  if (separators.length === 0) {
    plain = s;
  } else if (mixed) {
    const group = last === '.' ? ',' : '.';
    const [whole, fraction, extra] = s.split(last);
    if (extra !== undefined || !new RegExp(`^\\d{1,3}(\\${group}\\d{3})+$`).test(whole)) return bad;
    plain = `${whole.split(group).join('')}.${fraction}`;
  } else if (separators.length > 1) {
    if (!new RegExp(`^\\d{1,3}(\\${last}\\d{3})+$`).test(s)) return bad;
    plain = s.split(last).join('');
  } else if (AMBIGUOUS.test(s)) {
    const whole = s.replace(last, '');
    const decimal = s.replace(last, '.');
    return { value: null, error: `Type ${whole} for the large number or ${decimal}0 for the decimal.` };
  } else {
    plain = s.replace(last, '.');
  }

  const value = Number(plain);
  return Number.isFinite(value) ? { value, error: '' } : bad;
}

/** Writes a number so that parseAmount reads the same number back. */
export function toInputText(n) {
  if (!isAmount(n)) return '';
  const s = String(n);
  return AMBIGUOUS.test(s) ? `${s}0` : s;
}

/** Gems you actually receive from a pack. */
export function packGems(pack) {
  return pack && isAmount(pack.gems) ? pack.gems + (isAmount(pack.bonus) ? pack.bonus : 0) : 0;
}

/** A pack can convert gems to money only with some gems, a price above zero and a currency. */
export function isUsablePack(pack) {
  return Boolean(pack && packGems(pack) > 0 && isAmount(pack.price) && pack.price > 0 && pack.currency);
}

/** Money value of a number of gems at a pack's rate, in the pack's currency, or null. */
export function gemsToMoney(gems, pack) {
  if (!isAmount(gems) || !isUsablePack(pack)) return null;
  return (gems * pack.price) / packGems(pack);
}

/** What 100 gems cost in this pack, in the pack's currency, or null. */
export function costPer100(pack) {
  return gemsToMoney(100, pack);
}

/**
 * Packs grouped by currency, cheapest gems first. Currencies are never ranked
 * against each other. `cheapest` is set only where there is something to beat.
 */
export function rankPacks(packs) {
  const groups = new Map();
  for (const pack of packs.filter(isUsablePack)) {
    if (!groups.has(pack.currency)) groups.set(pack.currency, []);
    groups.get(pack.currency).push({ pack, per100: costPer100(pack), cheapest: false });
  }
  return [...groups].map(([currency, entries]) => {
    entries.sort((a, b) => a.per100 - b.per100);
    if (entries.length > 1) {
      for (const entry of entries) entry.cheapest = entry.per100 === entries[0].per100;
    }
    return { currency, entries };
  });
}

/** The pack to start on: the cheapest in the wanted currency, else the cheapest in the first one listed. */
export function defaultPack(packs, currency) {
  const groups = rankPacks(packs);
  const group = groups.find((g) => g.currency === currency) || groups[0];
  return group ? group.entries[0].pack : null;
}

/**
 * The whole comparison.
 *
 * rows:  [{name, qty: number|null, gemsPerUnit: number|null, needed: boolean}]
 * price: null | {gems: number} | {money: number, currency: string}
 * pack:  the reference gem pack, or null
 *
 * status is one of
 *   empty              no items
 *   not-valued         items, but none that can be counted has a value
 *   no-price           nothing to compare with yet
 *   free               the price is zero, so there is no ratio
 *   zero-value         the counted items are worth 0
 *   no-pack            priced in money and no pack to convert gems
 *   currency-mismatch  offer and pack use different currencies
 *   ok                 differencePct is set: above 0 is a discount, below 0 a premium
 */
export function evaluateOffer({ rows, price, pack }) {
  const counted = [];
  const unvalued = [];
  const noQuantity = [];
  const excluded = [];

  for (const row of rows) {
    if (row.needed === false) excluded.push(row);
    else if (!isAmount(row.qty)) noQuantity.push(row);
    else if (!isAmount(row.gemsPerUnit)) unvalued.push(row);
    else counted.push({ ...row, gems: row.qty * row.gemsPerUnit });
  }

  const usablePack = isUsablePack(pack) ? pack : null;
  const missing = unvalued.length + noQuantity.length;
  const knowsValue = rows.length > 0 && !(counted.length === 0 && missing > 0);
  const totalGems = knowsValue ? counted.reduce((sum, row) => sum + row.gems, 0) : null;

  const breakdown = counted
    .map((row) => ({
      ...row,
      money: gemsToMoney(row.gems, usablePack),
      share: totalGems > 0 ? row.gems / totalGems : 0,
    }))
    .sort((a, b) => b.gems - a.gems);

  const result = {
    status: 'ok',
    totalGems,
    totalMoney: totalGems === null ? null : gemsToMoney(totalGems, usablePack),
    moneyCurrency: usablePack ? usablePack.currency : null,
    isMinimum: knowsValue && missing > 0,
    breakdown,
    unvalued,
    noQuantity,
    excluded,
    paidMoney: null,          // a gem price converted with the pack
    gemsPerGemPaid: null,
    gemsPerMoneyPaid: null,
    moneyPerMoneyPaid: null,
    differencePct: null,
  };

  const inGems = Boolean(price && isAmount(price.gems));
  const inMoney = Boolean(price && !inGems && isAmount(price.money) && price.currency);
  const paid = inGems ? price.gems : inMoney ? price.money : null;
  const sameCurrency = Boolean(inMoney && usablePack && usablePack.currency === price.currency);

  if (inGems) result.paidMoney = gemsToMoney(paid, usablePack);
  if (totalGems !== null && paid > 0) {
    if (inGems) result.gemsPerGemPaid = totalGems / paid;
    if (inMoney) result.gemsPerMoneyPaid = totalGems / paid;
    if (sameCurrency) result.moneyPerMoneyPaid = result.totalMoney / paid;
  }

  if (rows.length === 0) result.status = 'empty';
  else if (totalGems === null) result.status = 'not-valued';
  else if (paid === null) result.status = 'no-price';
  else if (paid === 0) result.status = 'free';
  else if (totalGems === 0) result.status = 'zero-value';
  else if (inMoney && !usablePack) result.status = 'no-pack';
  else if (inMoney && !sameCurrency) result.status = 'currency-mismatch';
  else {
    const value = inGems ? totalGems : result.totalMoney;
    result.differencePct = ((value - paid) / value) * 100;
  }
  return result;
}

/** Same name apart from case and spacing means the same item. */
export function nameKey(name) {
  return String(name ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

const customId = (name) => `name:${nameKey(name)}`;

/** "Limit 1 per player. Until 2026-12-31 (UTC)." for a pack or an offer, or an empty string. */
export function termsText({ limit, from, to }, now = new Date()) {
  const day = (time) => time.slice(0, 10);
  const parts = [];
  if (limit) parts.push(`Can be bought ${limit === 1 ? 'once' : `${limit} times`}.`);
  if (from && new Date(from) > now) parts.push(`From ${day(from)} (UTC).`);
  if (to) parts.push(`Until ${day(to)} (UTC).`);
  return parts.join(' ');
}

/** The file may be days old, so what has ended since is left out. */
export const hasEnded = ({ to }, now = new Date()) => Boolean(to) && new Date(to) < now;
export const hasStarted = ({ from }, now = new Date()) => !from || new Date(from) <= now;

/** Whole days since the prices were last checked, or null without a readable date. */
export function daysSince(date, now = new Date()) {
  const then = Date.parse(date);
  return Number.isNaN(then) ? null : Math.max(0, Math.floor((now - then) / 86_400_000));
}

/**
 * Prices the person typed for offers in the file, from saved entries [{id, was, price}].
 * One is dropped when the file's own price has changed since, because it is out of date too.
 */
export function restorePrices(saved, offers) {
  const prices = new Map();
  if (!Array.isArray(saved)) return prices;
  for (const entry of saved) {
    const offer = offers.find((o) => o.id === entry?.id);
    const { price } = entry ?? {};
    if (!offer || JSON.stringify(offer.price) !== JSON.stringify(entry.was)) continue;
    if (isAmount(price?.gems)) prices.set(offer.id, { gems: price.gems });
    else if (isAmount(price?.money) && /^[A-Z]{3}$/.test(price.currency)) prices.set(offer.id, { money: price.money, currency: price.currency });
  }
  return prices;
}

/** Checks the file's shape. Unknown numbers become null; packs that can't convert are left out. */
export function normaliseData(raw) {
  const list = (value) => (Array.isArray(value) ? value.filter((v) => v && typeof v === 'object') : []);
  const amount = (value) => (isAmount(value) ? value : null);
  const text = (value) => (value === null || value === undefined ? '' : String(value));
  const code = (value) => text(value).trim().toUpperCase();
  const time = (value) => (Number.isNaN(Date.parse(text(value))) ? '' : text(value));
  const terms = (o) => ({ limit: amount(o.limit) || null, from: time(o.from), to: time(o.to), note: text(o.note) });
  const src = raw && typeof raw === 'object' ? raw : {};

  const price = (p) => {
    if (p && isAmount(p.gems)) return { gems: p.gems };
    if (p && isAmount(p.money) && code(p.currency)) return { money: p.money, currency: code(p.currency) };
    return null;
  };

  return {
    updated: text(src.updated),
    checked: text(src.checked || src.updated),
    country: code(src.country),
    gemPacks: list(src.gemPacks)
      .map((p) => ({
        id: text(p.id), name: text(p.name || p.id), gems: amount(p.gems), bonus: amount(p.bonus) || 0,
        price: amount(p.price), currency: code(p.currency), where: text(p.where),
        source: text(p.source), asOf: text(p.asOf), ...terms(p),
      }))
      .filter((p) => p.id && isUsablePack(p)),
    items: list(src.items)
      .map((i) => ({
        id: text(i.id), name: text(i.name || i.id), gemsPerUnit: amount(i.gemsPerUnit),
        source: text(i.source), asOf: text(i.asOf), note: text(i.note),
      }))
      .filter((i) => i.id),
    offers: list(src.offers)
      .map((o) => ({
        id: text(o.id), name: text(o.name || o.id), category: text(o.category), price: price(o.price),
        contents: list(o.contents).map((c) => ({ item: text(c.item), qty: amount(c.qty) })).filter((c) => c.item),
        source: text(o.source), asOf: text(o.asOf), ...terms(o),
      }))
      .filter((o) => o.id),
  };
}

/**
 * Turns saved entries [{id, name, gems}] into a Map. A value typed for an item
 * by name moves to the file's item once the file knows that name.
 */
export function restoreValues(saved, items) {
  const values = new Map();
  if (!Array.isArray(saved)) return values;
  const byName = new Map(items.map((i) => [nameKey(i.name), i]));
  const entries = saved.filter((e) => e && typeof e.id === 'string' && (e.gems === null || isAmount(e.gems)));
  const byId = new Set(entries.map((e) => e.id));

  for (const { id, name, gems } of entries) {
    const known = id.startsWith('name:') ? byName.get(id.slice(5)) : null;
    if (!known) values.set(id, { name: String(name || id), gems });
    else if (!byId.has(known.id)) values.set(known.id, { name: known.name, gems });
  }
  return values;
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

const STORE_KEY = 'mhn-offer-value:item-values';
const PRICES_KEY = 'mhn-offer-value:own-prices';
const PACK_KEY = 'mhn-offer-value:own-pack';
const LOCALE = 'en';                 // the page is in English, so its numbers are too
const STALE_DAYS = 3;                // prices are checked daily
const DATA_URL = 'data/offers.json';
const GEMS = 'GEMS';
const CATEGORIES = {
  LIMITED_TIME: 'Limited time', BUNDLE_PACKS: 'Bundles', PASSES: 'Passes', MATERIALS: 'Materials', PREMIUM_QUESTS: 'Premium quests',
};
const OWN_OFFER = '';
const OWN_PACK = '';

function initPage() {
  const $ = (id) => document.getElementById(id);

  let data = normaliseData(null);
  let itemsById = new Map();
  let values = new Map();        // the person's values: id -> {name, gems: number|null}
  let ownPrices = new Map();     // offer id -> the price the person typed for it
  let undoValues = null;
  let rows = [];
  let nextRow = 1;
  let ownDraft = null;           // the hand-built offer, kept while a file offer is shown
  let pickedPack = null;         // null: follow the cheapest pack; OWN_PACK or a pack id once chosen
  let currencyNames = null;
  const itemEntries = new Map(); // id -> {input, note} in the "Item values" card

  /* ----- small helpers ----- */

  /** Creates an element. Children are nodes or strings; strings become text nodes. */
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children);
    return node;
  }

  const number = (n, options) => n.toLocaleString(LOCALE, options);

  function amountText(n) {
    return n !== 0 && Math.abs(n) < 1
      ? number(n, { maximumSignificantDigits: 3 })
      : number(n, { maximumFractionDigits: 2 });
  }

  const gemsText = (n) => `${amountText(n)} ${n === 1 ? 'gem' : 'gems'}`;

  function moneyText(n, currency, extraDigit = false) {
    try {
      const plain = new Intl.NumberFormat(LOCALE, { style: 'currency', currency });
      if (!extraDigit) return plain.format(n);
      const digits = plain.resolvedOptions().maximumFractionDigits;
      return new Intl.NumberFormat(LOCALE, {
        style: 'currency', currency, minimumFractionDigits: digits, maximumFractionDigits: digits + 1,
      }).format(n);
    } catch {
      return `${amountText(n)} ${currency}`;   // not a real currency code
    }
  }

  const priceText = (price) => (price.gems !== undefined ? gemsText(price.gems) : moneyText(price.money, price.currency));
  const percentText = (n) => `${number(n, { maximumFractionDigits: 1 })}%`;

  function currencyLabel(code) {
    try {
      currencyNames ??= new Intl.DisplayNames(['en'], { type: 'currency' });
      const name = currencyNames.of(code);
      return name && name !== code ? `${code}, ${name}` : code;
    } catch {
      return code;
    }
  }

  /** "Source: example.com, as of 2026-01-31." with a link when the source is a web address. */
  function sourceNodes({ source, asOf }) {
    let where = source || 'not given';
    if (/^https?:\/\/\S+$/i.test(source)) {
      try {
        const url = new URL(source);
        where = el('a', { href: url.href, target: '_blank', rel: 'noopener noreferrer' }, url.hostname.replace(/^www\./, ''));
      } catch { /* leave it as text */ }
    }
    return ['Source: ', where, ...(asOf ? [', as of ', el('span', { className: 'date' }, asOf), '.'] : [', date not given.'])];
  }

  function show(node, ...children) {
    node.replaceChildren(...children);
    node.hidden = children.length === 0;
  }

  /** Reads a numeric box and marks it invalid when it can't be read. */
  function readAmount(input) {
    const parsed = parseAmount(input.value);
    if (parsed.error) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    return parsed;
  }

  /* ----- item values ----- */

  function valueOf(id) {
    if (values.has(id)) return values.get(id).gems;
    return itemsById.get(id)?.gemsPerUnit ?? null;
  }

  function setValue(id, name, gems) {
    const fileItem = itemsById.get(id);
    if (fileItem && fileItem.gemsPerUnit === gems) values.delete(id);
    else if (fileItem || gems !== null || values.has(id)) values.set(id, { name, gems });
    setUndo(null);
    saveValues();
    listCustomItem(id);
  }

  function saveValues() {
    save(STORE_KEY, [...values]
      .filter(([id, v]) => v.gems !== null || itemsById.has(id))
      .map(([id, v]) => ({ id, name: v.name, gems: v.gems })));
  }

  /** Keeps a list in this browser; an empty one is removed. */
  function save(key, entries) {
    try {
      if (entries.length) localStorage.setItem(key, JSON.stringify(entries));
      else localStorage.removeItem(key);
      $('storageNote').hidden = true;
    } catch {
      $('storageNote').hidden = false;
    }
  }

  function load(key) {
    try {
      return JSON.parse(localStorage.getItem(key) || '[]');
    } catch {
      return [];
    }
  }

  function setUndo(previous) {
    undoValues = previous;
    $('undoReset').hidden = previous === null;
    $('resetStatus').textContent = previous === null ? '' : 'Your values were removed.';
  }

  /** Explains where the value in use comes from. */
  function valueNote(id) {
    const fileItem = itemsById.get(id);
    const current = valueOf(id);
    const missing = 'No value yet, so it is not in the total.';
    if (!fileItem) return current === null ? [missing] : ['Your value.'];

    const extra = fileItem.note ? [` ${fileItem.note}`] : [];
    if (fileItem.gemsPerUnit === null) {
      return [current === null ? `The file has no value for this. ${missing} ` : 'Your value. The file has none. ', ...sourceNodes(fileItem), ...extra];
    }
    if (!values.has(id)) return ['File value. ', ...sourceNodes(fileItem), ...extra];
    const lead = current === null ? missing : 'Your value.';
    return [`${lead} The file says ${gemsText(fileItem.gemsPerUnit)}. `, ...sourceNodes(fileItem), ...extra];
  }

  function buildItemList() {
    itemEntries.clear();
    $('itemList').replaceChildren();
    $('itemNames').replaceChildren();
    for (const item of data.items) addItemEntry(item.id, item.name);
    for (const [id, v] of values) if (!itemsById.has(id)) addItemEntry(id, v.name);
    updateItemListState();
  }

  function listCustomItem(id) {
    if (itemEntries.has(id) || !values.has(id)) return;
    addItemEntry(id, values.get(id).name);
    updateItemListState();
  }

  function addItemEntry(id, name) {
    const inputId = `item-value-${itemEntries.size + 1}`;
    const input = el('input', { id: inputId, type: 'text', inputMode: 'decimal', autocomplete: 'off' });
    const error = el('p', { id: `${inputId}-error`, className: 'error', hidden: true });
    const note = el('p', { id: `${inputId}-note`, className: 'note' });
    input.setAttribute('aria-describedby', `${error.id} ${note.id}`);
    input.addEventListener('input', () => {
      const { value, error: problem } = readAmount(input);
      show(error, ...(problem ? [problem] : []));
      setValue(id, name, value);
      update(input);
    });
    const label = el('label', {}, name, el('span', { className: 'unit' }, ' gems each'));
    label.htmlFor = inputId;
    $('itemList').append(el('li', { className: 'item-entry' }, label, input, el('div', { className: 'item-notes' }, error, note)));
    $('itemNames').append(el('option', { value: name }));
    itemEntries.set(id, { input, error, note });
  }

  function updateItemListState() {
    const count = itemEntries.size;
    $('itemListSummary').textContent = `Show all item values (${count})`;
    $('itemDetails').hidden = count === 0;
    $('itemListEmpty').hidden = count > 0;
  }

  /* ----- offer rows ----- */

  function addRow({ itemId = null, name = '', qtyText = '1', needed = true, draftGems = null, fileQty = null } = {}) {
    const key = nextRow++;
    const row = { key, itemId, itemName: name, draftGems, fileQty };
    const field = (part, labelText, input) => {
      input.id = `row-${key}-${part}`;
      input.setAttribute('aria-describedby', `row-${key}-error row-${key}-note`);
      const label = el('label', {}, labelText);
      label.htmlFor = input.id;
      return el('div', { className: `field field-${part}` }, label, input);
    };

    row.name = el('input', { type: 'text', autocomplete: 'off', value: name, maxLength: 80 });
    row.name.setAttribute('list', 'itemNames');
    row.qty = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: qtyText });
    row.gems = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off' });
    row.needed = el('input', { type: 'checkbox', checked: needed });
    row.remove = el('button', { type: 'button', className: 'remove' }, 'Remove');
    row.error = el('p', { id: `row-${key}-error`, className: 'error', hidden: true });
    row.note = el('p', { id: `row-${key}-note`, className: 'note', hidden: true });

    row.group = el('div', { className: 'row-grid', role: 'group' },
      field('item', 'Item', row.name),
      field('qty', 'Quantity', row.qty),
      field('gems', 'Gems each', row.gems),
      el('label', { className: 'check' }, row.needed, el('span', {}, 'I need this')),
      row.remove);
    row.el = el('li', { className: 'offer-row' }, row.group, row.error, row.note);

    row.name.addEventListener('input', () => {
      if (knownItem(row.name.value)) commitName(row);
      update(row.name);
    });
    row.name.addEventListener('change', () => { commitName(row); update(row.name); });
    row.qty.addEventListener('input', () => update(row.qty));
    row.needed.addEventListener('change', () => update());
    row.gems.addEventListener('input', () => {
      const { value } = readAmount(row.gems);
      if (row.itemId) setValue(row.itemId, displayName(row), value);
      else row.draftGems = value;
      update(row.gems);
    });
    row.remove.addEventListener('click', () => removeRow(row));

    rows.push(row);
    $('rows').append(row.el);
    return row;
  }

  function removeRow(row) {
    const index = rows.indexOf(row);
    rows.splice(index, 1);
    row.el.remove();
    update();
    const next = rows[index] || rows[index - 1];
    (next ? next.remove : $('addRow')).focus();
  }

  /** The id for a name the page already knows, from the file or from the person. */
  function knownItem(name) {
    const key = nameKey(name);
    if (!key) return null;
    const fileItem = data.items.find((i) => nameKey(i.name) === key);
    if (fileItem) return fileItem.id;
    return values.has(customId(name)) ? customId(name) : null;
  }

  /** Ties a row to the item its name stands for. A value typed before the name is kept. */
  function commitName(row) {
    const name = row.name.value.trim();
    if (row.itemId && nameKey(name) === nameKey(displayName(row))) return;
    row.itemId = name ? knownItem(name) || customId(name) : null;
    row.itemName = name;
    if (row.itemId && row.draftGems !== null) {
      if (valueOf(row.itemId) === null) setValue(row.itemId, name, row.draftGems);
      row.draftGems = null;
    }
  }

  function displayName(row) {
    return row.itemId ? itemsById.get(row.itemId)?.name || row.itemName : row.name.value.trim();
  }

  const rowGems = (row) => (row.itemId ? valueOf(row.itemId) : row.draftGems);
  const isBlank = (row) => !row.itemId && !row.name.value.trim() && row.draftGems === null;

  /* ----- the offer ----- */

  const currentOffer = () => data.offers.find((o) => o.id === $('offerSelect').value) || null;

  function snapshot() {
    return {
      name: $('offerName').value,
      amount: $('priceAmount').value,
      unit: $('priceUnit').value,
      rows: rows.map((r) => ({
        itemId: r.itemId, name: r.name.value, qtyText: r.qty.value, needed: r.needed.checked, draftGems: r.draftGems,
      })),
    };
  }

  function fillOffer({ name, amount, unit, rows: contents }) {
    $('offerName').value = name;
    $('priceAmount').value = amount;
    if (unit) $('priceUnit').value = unit;
    rows = [];
    $('rows').replaceChildren();
    contents.forEach(addRow);
  }

  function chooseOffer() {
    const offer = currentOffer();
    if (!offer) {
      fillOffer(ownDraft || { name: '', amount: '', unit: '', rows: [{}] });
      ownDraft = null;
    } else {
      const price = ownPrices.get(offer.id) ?? offer.price;
      fillOffer({
        name: offer.name,
        amount: price ? toInputText(price.gems ?? price.money) : '',
        unit: price ? price.currency || GEMS : '',
        rows: offer.contents.map(({ item, qty }) => ({
          itemId: item, name: itemsById.get(item)?.name || item, qtyText: toInputText(qty), fileQty: qty,
        })),
      });
    }
    update();
  }

  function readPrice() {
    const { value, error } = readAmount($('priceAmount'));
    const unit = $('priceUnit').value;
    show($('priceError'), ...(error ? [error] : []));
    if (value === null) return null;
    return unit === GEMS ? { gems: value } : { money: value, currency: unit };
  }

  const samePrice = (a, b) => Boolean(a && b) && a.gems === b.gems && a.money === b.money && a.currency === b.currency;

  /** Remembers a price typed for an offer from the file. Typing the file's price again forgets it. */
  function rememberPrice() {
    const offer = currentOffer();
    if (!offer) return;
    const price = readPrice();
    if (!price || samePrice(price, offer.price)) ownPrices.delete(offer.id);
    else ownPrices.set(offer.id, price);
    save(PRICES_KEY, [...ownPrices].map(([id, own]) => ({ id, was: data.offers.find((o) => o.id === id).price, price: own })));
  }

  function updateOfferNote(price) {
    const offer = currentOffer();
    if (!offer) return show($('offerNote'));
    let lead = 'Price and quantities are from the file. ';
    if (!offer.price) lead = 'The file has no price for this offer. Quantities are from the file. ';
    else if (!samePrice(offer.price, price)) lead = `You changed the price. The file says ${priceText(offer.price)}. `;
    show($('offerNote'), lead, ...[termsText(offer), offer.note].filter(Boolean).map((t) => `${t} `), ...sourceNodes(offer));
  }

  /* ----- gem packs ----- */

  function readOwnPack() {
    const gems = readAmount($('packGems'));
    const price = readAmount($('packPrice'));
    const zero = (gems.value === 0 && 'Gems must be more than 0.') || (price.value === 0 && 'The pack price must be more than 0.');
    const problem = gems.error || price.error || zero;
    show($('packError'), ...(problem ? [problem] : []));
    const pack = { id: OWN_PACK, name: 'your pack', gems: gems.value, bonus: 0, price: price.value, currency: $('packCurrency').value };
    return isUsablePack(pack) ? pack : null;
  }

  /** Kept as typed, so that a half-finished pack comes back too. */
  function saveOwnPack() {
    const [gems, price, currency] = ['packGems', 'packPrice', 'packCurrency'].map((id) => $(id).value);
    save(PACK_KEY, gems || price ? [{ gems, price, currency }] : []);
  }

  function restoreOwnPack() {
    const [saved] = [load(PACK_KEY)].flat();
    if (!saved) return;
    $('packGems').value = String(saved.gems ?? '');
    $('packPrice').value = String(saved.price ?? '');
    if ([...$('packCurrency').options].some((o) => o.value === saved.currency)) $('packCurrency').value = saved.currency;
    if (readOwnPack()) pickedPack = OWN_PACK;
  }

  function buildPacks() {
    const list = $('packList');
    list.replaceChildren();
    for (const { currency, entries } of rankPacks(data.gemPacks)) {
      const options = entries.map(({ pack, per100 }) => {
        const radio = el('input', { type: 'radio', name: 'pack', value: pack.id });
        radio.addEventListener('change', () => { pickedPack = pack.id; update(); });
        const where = { app: 'In the app', web: 'Web store' }[pack.where] || pack.where;
        const gems = pack.bonus > 0
          ? `${amountText(pack.gems)} + ${amountText(pack.bonus)} bonus gems`
          : gemsText(pack.gems);
        return el('li', { className: 'pack' },
          el('label', { className: 'pack-label' },
            radio,
            el('span', { className: 'pack-text' },
              el('strong', {}, pack.name),
              el('span', {}, `${gems} for ${moneyText(pack.price, currency)}${where ? `. ${where}` : ''}`)),
            el('span', { className: 'pack-rate' },
              el('strong', {}, moneyText(per100, currency, true)),
              el('span', {}, 'per 100 gems'),
              el('span', { className: 'badge', hidden: true, 'data-pack': pack.id }, `Cheapest in ${currency}`))),
          el('p', { className: 'note' }, ...[termsText(pack), pack.note].filter(Boolean).map((t) => `${t} `), ...sourceNodes(pack)));
      });
      list.append(el('h3', {}, `Packs in ${currency}`), el('ul', { className: 'plain' }, ...options));
    }
    const hasPacks = data.gemPacks.length > 0;
    $('ownPackChoice').hidden = !hasPacks;
  }

  /** The pack in use, with the radio buttons and prices kept in step. */
  function referencePack(price) {
    const own = readOwnPack();
    const hasPacks = data.gemPacks.length > 0;
    const auto = defaultPack(data.gemPacks, price?.currency ?? $('priceUnit').value);
    const pack = !hasPacks || pickedPack === OWN_PACK ? own
      : data.gemPacks.find((p) => p.id === pickedPack) || auto;

    const checkedId = !hasPacks || pickedPack === OWN_PACK ? OWN_PACK : pack.id;
    for (const radio of document.querySelectorAll('input[name="pack"]')) radio.checked = radio.value === checkedId;

    const cheapest = new Set(rankPacks(own ? [...data.gemPacks, own] : data.gemPacks)
      .flatMap((g) => g.entries).filter((e) => e.cheapest).map((e) => e.pack.id));
    for (const badge of document.querySelectorAll('.badge[data-pack]')) badge.hidden = !cheapest.has(badge.dataset.pack);

    $('ownPackRate').textContent = own
      ? `${moneyText(costPer100(own), own.currency, true)} per 100 gems${cheapest.has(OWN_PACK) ? `, cheapest in ${own.currency}` : ''}`
      : 'Type gems and price to see the cost per 100 gems.';
    return pack;
  }

  /* ----- all offers at a glance ----- */

  /** Every offer with its price and real value, best discount first. Follows the item values and the chosen pack. */
  let overviewShown = '';

  function renderOverview(chosen) {
    // Each price is compared with a pack in its own currency: the chosen one if it fits, else the cheapest in the file.
    const packFor = (currency) => (!currency || chosen?.currency === currency ? chosen : packIn(currency));
    const packIn = (currency) => data.gemPacks.some((p) => p.currency === currency) ? defaultPack(data.gemPacks, currency) : null;
    const storeCurrency = data.offers.find((o) => o.price?.currency)?.price.currency;
    const pack = packFor(storeCurrency);
    const entries = data.offers.map((offer) => {
      const contents = offer.contents.map(({ item, qty }) => ({
        name: itemsById.get(item)?.name || item, qty, gemsPerUnit: valueOf(item), needed: true,
      }));
      const price = ownPrices.get(offer.id) ?? offer.price;
      const entryPack = packFor(price?.currency);
      return { offer, contents, price, pack: entryPack, result: evaluateOffer({ rows: contents, price, pack: entryPack }) };
    });
    // Rebuilding under the pointer would swallow a click, so leave the list alone when nothing in it changes.
    const signature = JSON.stringify([entries, pack, chosen, values.size]);
    if (signature === overviewShown) return;
    overviewShown = signature;

    const rank = ({ result }) => result.differencePct ?? -Infinity;
    const valued = entries.filter((e) => e.result.totalGems !== null).sort((a, b) => rank(b) - rank(a) || 0);
    const rest = entries.filter((e) => e.result.totalGems === null);

    $('overview').replaceChildren(...valued.map(overviewEntry));
    $('overviewRest').replaceChildren(...rest.map(overviewEntry));
    $('overviewRestSummary').textContent = `Offers without a known value (${rest.length})`;
    $('overviewRestBox').hidden = rest.length === 0;
    $('overviewCard').hidden = entries.length === 0;
    show($('overviewPack'), ...(pack
      ? [`Money values use ${pack.name}: ${moneyText(costPer100(pack), pack.currency, true)} per 100 gems. `, 
        ...(pack.note ? [`${pack.note} If you have used it already, gems cost you more and these offers are worth more. `] : []),
        el('a', { href: '#packHeading' }, 'Change the gem pack')]
      : [el('a', { href: '#packHeading' }, 'Choose a gem pack'), ' to see values in money.']));

    const own = [];
    if (chosen && storeCurrency && chosen.currency !== storeCurrency) {
      own.push(`Your ${chosen.currency} pack counts only for offers where you typed a price in ${chosen.currency}. Select an offer to type its price.`);
    }
    if (ownPrices.size) own.push(`Uses ${ownPrices.size} ${ownPrices.size === 1 ? 'price' : 'prices'} you typed.`);
    if (values.size) own.push(`Uses ${values.size} item ${values.size === 1 ? 'value' : 'values'} you changed.`);
    show($('overviewOwn'), ...(own.length ? [own.join(' ')] : []));
  }

  function overviewEntry({ offer, contents, price, pack, result }) {
    const [tone, headline] = verdict(result, price, pack);
    const open = el('button', { type: 'button', className: 'link' }, offer.name);
    open.addEventListener('click', () => {
      $('offerSelect').value = offer.id;
      $('offerSelect').dispatchEvent(new Event('change'));
      $('offerHeading').scrollIntoView();
      $('offerSelect').focus({ preventScroll: true });
    });
    const worth = result.totalGems === null ? 'Not known'
      : `${result.isMinimum ? 'At least ' : ''}${result.totalMoney === null ? '' : `${moneyText(result.totalMoney, result.moneyCurrency)}, `}${gemsText(result.totalGems)}`;
    const list = contents.map((c) => (c.qty === null ? c.name : `${c.name} × ${amountText(c.qty)}`)).join(', ');
    return el('li', { className: 'overview-entry' },
      el('div', { className: 'overview-head' }, open, el('span', { className: `tag ${tone}` }, headline)),
      el('dl', { className: 'overview-numbers' },
        el('div', {}, el('dt', {}, ownPrices.has(offer.id) ? 'Your price' : 'Price'), el('dd', {}, price ? priceText(price) : 'Not known')),
        el('div', {}, el('dt', {}, 'Real value'), el('dd', {}, worth))),
      el('p', { className: 'note' }, [`${list}.`, termsText(offer), offer.note].filter(Boolean).join(' ')));
  }

  /* ----- result ----- */

  /** Names for a sentence: "A, B and C". */
  function nameList(list) {
    const names = list.map((r) => r.name);
    return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  }

  function verdict(result, price, pack) {
    const { status, differencePct: diff, isMinimum } = result;
    switch (status) {
      case 'empty': return ['plain', 'Nothing to value yet', 'Add the items the offer contains.'];
      case 'not-valued': return ['plain', 'Nothing valued yet', 'Fill in the quantity and gems each for at least one item.'];
      case 'no-price': return ['plain', 'No price yet', 'Type the price to see the discount or premium.'];
      case 'free': return ['good', 'Free', 'The price is 0, so there is no discount to work out. Anything you use is a gain.'];
      case 'zero-value': return ['bad', isMinimum ? 'Worth 0 gems so far' : 'Worth nothing to you', 'The items that count add up to 0 gems.'];
      case 'no-pack': return ['plain', 'Needs a gem pack', `The offer is priced in ${price.currency}. Choose or type a gem pack in ${price.currency} to compare.`];
      case 'currency-mismatch': return ['plain', `Can't compare ${price.currency} with ${pack.currency}`,
        `The offer is priced in ${price.currency} and the gem pack in ${pack.currency}. Choose or type a gem pack in ${price.currency}.`];
      default:
    }
    if (Math.abs(diff) < 0.05) {
      return ['plain', isMinimum ? 'No discount so far' : 'No discount', 'You pay what the items that count are worth.'];
    }
    if (diff > 0) {
      return ['good', `${isMinimum ? 'At least ' : ''}${percentText(diff)} discount`, 'You pay less than the items that count are worth.'];
    }
    return ['bad', `${isMinimum ? 'At most ' : ''}${percentText(-diff)} premium`, 'You pay more than the items that count are worth.'];
  }

  function renderResult(result, price, pack) {
    const { totalGems, totalMoney, moneyCurrency, isMinimum } = result;
    const name = $('offerName').value.trim();
    $('resultName').textContent = name ? `For ${name}` : '';
    $('resultName').hidden = !name;

    $('totalLabel').textContent = isMinimum ? 'Real value, at least' : 'Real value';
    $('totalGems').textContent = totalGems === null ? '–' : gemsText(totalGems);
    if (totalGems === null) $('totalMoney').textContent = 'No items valued yet';
    else if (totalMoney === null) $('totalMoney').textContent = 'Choose or type a gem pack to see this in money';
    else $('totalMoney').textContent = `${moneyText(totalMoney, moneyCurrency)} at ${moneyText(costPer100(pack), moneyCurrency, true)} per 100 gems`;

    const [tone, headline, detail] = verdict(result, price, pack);
    $('verdict').className = `panel ${tone}`;
    $('verdictHeadline').textContent = headline;
    $('verdictDetail').textContent = detail;

    const facts = [];
    if (price) {
      facts.push(['Price paid', priceText(price)]);
      if (result.paidMoney !== null && result.paidMoney > 0) facts.push(['Price paid in money', moneyText(result.paidMoney, moneyCurrency)]);
    }
    if (result.gemsPerGemPaid !== null) facts.push(['Value per gem paid', gemsText(result.gemsPerGemPaid)]);
    if (result.moneyPerMoneyPaid !== null) facts.push([`Value per ${moneyText(1, price.currency)} paid`, moneyText(result.moneyPerMoneyPaid, price.currency)]);
    if (result.gemsPerMoneyPaid !== null) facts.push([`Gems of value per ${moneyText(1, price.currency)} paid`, gemsText(result.gemsPerMoneyPaid)]);
    $('facts').replaceChildren(...facts.map(([label, value]) =>
      el('div', { className: 'fact' }, el('dt', {}, label), el('dd', {}, value))));

    const warnings = [];
    if (isMinimum) warnings.push('This is a minimum, because some items are missing from the total.');
    if (result.unvalued.length) warnings.push(`Not valued: ${nameList(result.unvalued)}.`);
    if (result.noQuantity.length) warnings.push(`No quantity: ${nameList(result.noQuantity)}.`);
    show($('warnings'), ...warnings.map((text) => el('p', {}, text)));

    if (pack && pack.id !== OWN_PACK) show($('packUsed'), `Gem pack used: ${pack.name}. `, ...sourceNodes(pack));
    else show($('packUsed'));

    $('breakdown').replaceChildren(...result.breakdown.map((row) => {
      const bar = el('span', { className: 'bar-fill' });
      bar.style.width = `${row.share * 100}%`;
      const worth = row.money === null ? gemsText(row.gems) : `${gemsText(row.gems)}, ${moneyText(row.money, moneyCurrency)}`;
      return el('li', {},
        el('div', { className: 'bar-text' },
          el('span', { className: 'bar-name' }, `${row.name} × ${amountText(row.qty)}`),
          el('span', { className: 'bar-share' }, percentText(row.share * 100))),
        el('div', { className: 'bar', 'aria-hidden': 'true' }, bar),
        el('div', { className: 'bar-worth' }, worth));
    }));
    $('breakdownEmpty').hidden = result.breakdown.length > 0;
    show($('excluded'), ...(result.excluded.length ? [`Not counted because you don't need it: ${nameList(result.excluded)}.`] : []));

    announce(totalGems === null ? headline : `${headline}. ${$('totalLabel').textContent}: ${gemsText(totalGems)}.`);
  }

  let announceTimer;
  /** Tells screen readers the outcome once typing pauses, not on every key. */
  function announce(message) {
    clearTimeout(announceTimer);
    announceTimer = setTimeout(() => {
      if ($('announcer').textContent !== message) $('announcer').textContent = message;
    }, 800);
  }

  /** Recomputes everything. `typing` is the box being edited, whose text is left alone. */
  function update(typing = null) {
    const price = readPrice();
    const pack = referencePack(price);

    rows.forEach((row, index) => {
      const gems = rowGems(row);
      if (row.gems !== typing) {
        row.gems.value = toInputText(gems);
      }
      const gemsError = readAmount(row.gems).error;
      const qty = readAmount(row.qty);
      row.qtyValue = qty.value;
      const blank = isBlank(row);
      row.label = displayName(row) || `Unnamed item ${index + 1}`;
      row.group.setAttribute('aria-label', blank ? `Item ${index + 1}` : row.label);
      row.remove.setAttribute('aria-label', `Remove ${blank ? `item ${index + 1}` : row.label}`);
      row.el.classList.toggle('off', !row.needed.checked);

      const errors = [];
      if (qty.error) errors.push(`Quantity: ${qty.error}`);
      if (gemsError) errors.push(`Gems each: ${gemsError}`);
      show(row.error, ...(errors.length ? [errors.join(' ')] : []));

      const notes = blank ? [] : row.itemId ? valueNote(row.itemId) : ['Name this item to have its value remembered.'];
      if (row.fileQty !== null && row.fileQty !== qty.value) notes.push(` The file lists a quantity of ${amountText(row.fileQty)}.`);
      show(row.note, ...notes);
    });

    for (const [id, entry] of itemEntries) {
      if (entry.input !== typing) {
        entry.input.value = toInputText(valueOf(id));
        readAmount(entry.input);
        show(entry.error);
      }
      entry.note.replaceChildren(...valueNote(id));
    }
    $('resetValues').disabled = values.size === 0;
    updateOfferNote(price);

    const result = evaluateOffer({
      rows: rows.filter((r) => !isBlank(r)).map((r) => ({
        name: r.label, qty: r.qtyValue, gemsPerUnit: rowGems(r), needed: r.needed.checked,
      })),
      price,
      pack,
    });
    renderResult(result, price, pack);
    renderOverview(pack);
  }

  /* ----- start ----- */

  function fillCurrencies() {
    const inFile = [...data.gemPacks, ...data.offers.map((o) => o.price || {})].map((x) => x.currency).filter(Boolean);
    const common = [...new Set([...inFile, 'EUR', 'USD', 'GBP', 'JPY'])];
    const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('currency') : [];
    const rest = all.filter((code) => !common.includes(code));
    const option = (code) => el('option', { value: code }, currencyLabel(code));

    for (const [select, withGems] of [[$('priceUnit'), true], [$('packCurrency'), false]]) {
      select.replaceChildren();
      if (withGems) select.append(el('option', { value: GEMS }, 'Gems'));
      select.append(...common.map(option));
      if (rest.length) select.append(el('optgroup', { label: 'More currencies' }, ...rest.map(option)));
    }
  }

  async function loadData() {
    try {
      const response = await fetch(DATA_URL, { cache: 'no-cache' });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return { raw: await response.json(), failed: false };
    } catch (error) {
      console.warn(`${DATA_URL} could not be read:`, error);
      return { raw: null, failed: true };
    }
  }

  /** The store charges by country, so say whose prices these are. */
  function priceRegionText() {
    const currencies = [...new Set(data.offers.map((o) => o.price?.currency).filter(Boolean))];
    if (!currencies.length) return '';
    const seen = data.country ? ` as shown to a visitor in ${data.country}` : '';
    return `Store prices are in ${currencies.join(' and ')}${seen}. If your store shows another price, type it in, for the offer and for the gem pack.`;
  }

  /** The menu's offers, grouped the way the store groups them. */
  function offerOptions() {
    const groups = new Map(Object.keys(CATEGORIES).map((key) => [key, []]));
    for (const offer of data.offers) {
      if (!groups.has(offer.category)) groups.set(offer.category, []);
      groups.get(offer.category).push(offer);
    }
    const twice = (offer) => data.offers.filter((o) => o.name === offer.name).length > 1;
    const label = (offer) => (twice(offer) && offer.to ? `${offer.name} (until ${offer.to.slice(0, 10)})` : offer.name);
    return [...groups].filter(([, offers]) => offers.length).map(([key, offers]) =>
      el('optgroup', { label: CATEGORIES[key] || 'Other offers' }, ...offers.map((o) => el('option', { value: o.id }, label(o)))));
  }

  function start({ raw, failed }) {
    data = normaliseData(raw);
    const usablePacks = data.gemPacks.length;
    data.gemPacks = data.gemPacks.filter((p) => hasStarted(p) && !hasEnded(p));
    data.offers = data.offers.filter((o) => hasStarted(o) && !hasEnded(o));
    itemsById = new Map(data.items.map((i) => [i.id, i]));
    ownPrices = restorePrices(load(PRICES_KEY), data.offers);
    values = restoreValues(load(STORE_KEY), data.items);

    const skipped = (Array.isArray(raw?.gemPacks) ? raw.gemPacks.length : 0) - usablePacks;
    if (skipped > 0) console.warn(`${skipped} gem pack(s) in ${DATA_URL} have no usable price, gems or currency.`);

    const isEmpty = !data.offers.length && !data.items.length && !data.gemPacks.length;
    $('fileStatus').textContent = failed ? 'The price file could not be loaded. You can still type everything yourself.'
      : isEmpty ? 'The price file has no offers, item values or gem packs yet. Type what the shop shows and the page does the rest.'
      : [data.checked && `Prices last checked ${data.checked}.`, priceRegionText()].filter(Boolean).join(' ');
    const age = daysSince(data.checked);
    show($('overviewStale'), ...(age > STALE_DAYS ? [`These prices were last checked ${age} days ago and may have changed. Look in the store before you buy.`] : []));
    $('overviewHeading').textContent = age > STALE_DAYS ? `Offers on ${data.checked}` : 'Offers right now';
    $('fileStatus').className = failed || isEmpty ? 'notice' : 'note';
    $('fileStatus').hidden = !$('fileStatus').textContent;

    fillCurrencies();
    buildPacks();
    restoreOwnPack();
    buildItemList();

    $('offerSelect').replaceChildren(
      el('option', { value: OWN_OFFER }, 'My own offer'),
      ...offerOptions());
    $('offerPick').hidden = data.offers.length === 0;

    let shownOffer = OWN_OFFER;
    $('offerSelect').addEventListener('change', () => {
      if (shownOffer === OWN_OFFER) ownDraft = snapshot();
      shownOffer = $('offerSelect').value;
      chooseOffer();
    });
    $('offerName').addEventListener('input', () => update());
    $('priceAmount').addEventListener('input', () => { rememberPrice(); update(); });
    $('priceUnit').addEventListener('change', () => { rememberPrice(); update(); });
    $('addRow').addEventListener('click', () => { const row = addRow(); update(); row.name.focus(); });

    for (const id of ['packGems', 'packPrice', 'packCurrency']) {
      $(id).addEventListener('input', () => { pickedPack = OWN_PACK; saveOwnPack(); update(); });
    }
    $('ownPackRadio').addEventListener('change', () => { pickedPack = OWN_PACK; update(); });

    $('resetValues').addEventListener('click', () => {
      const previous = values;
      values = new Map();
      saveValues();
      buildItemList();
      setUndo(previous);
      update();
      $('undoReset').focus();
    });
    $('undoReset').addEventListener('click', () => {
      values = undoValues;
      saveValues();
      buildItemList();
      setUndo(null);
      update();
      $('resetValues').focus();
    });

    chooseOffer();
    $('app').hidden = false;
    $('loading').hidden = true;
  }

  loadData().then(start);
}

if (typeof document !== 'undefined') initPage();
