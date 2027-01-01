import { settings, icon } from './site.js';
import { combobox } from './combobox.js';
import { MENU, TEXT } from './value-text.js';

const isAmount = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0;

const AMBIGUOUS = /^[1-9]\d{0,2}[.,]\d{3}$/;

export function parseAmount(text) {
  const s = String(text ?? '').replace(/\s/g, '');
  if (s === '') return { value: null, error: '' };

  const bad = { value: null, error: 'badNumber' };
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
    return { value: null, error: 'ambiguous', whole, decimal: `${decimal}0` };
  } else {
    plain = s.replace(last, '.');
  }

  const value = Number(plain);
  return Number.isFinite(value) ? { value, error: '' } : bad;
}

export function toInputText(n) {
  if (!isAmount(n)) return '';
  const s = String(n);
  return AMBIGUOUS.test(s) ? `${s}0` : s;
}

export function priceIn(currency, usd, tiers) {
  if (!isAmount(usd)) return null;
  if (currency === 'USD') return { amount: usd, estimated: false };
  const known = tiers.filter((t) => t.USD > 0 && t[currency] > 0);
  const exact = known.find((t) => Math.abs(t.USD - usd) < 0.005);
  if (exact) return { amount: exact[currency], estimated: false };
  if (!known.length || usd === 0) return null;
  const distance = (t) => Math.abs(Math.log(t.USD / usd));
  const near = known.reduce((best, t) => (distance(t) < distance(best) ? t : best));
  const raw = usd * (near[currency] / near.USD);
  return { amount: currency === 'JPY' ? Math.max(10, Math.round(raw / 10) * 10) : Math.max(1, Math.round(raw)) - 0.01, estimated: true };
}

export const moneyUnit = (currency) => (currency === 'JPY' ? 100 : 1);

const packGems = (pack) => (isAmount(pack.gems) ? pack.gems : 0) + (isAmount(pack.bonus) ? pack.bonus : 0);

export const hasEnded = ({ to }, now = new Date()) => Boolean(to) && new Date(to) < now;
export const hasStarted = ({ from }, now = new Date()) => !from || new Date(from) <= now;

export function daysSince(date, now = new Date()) {
  const then = Date.parse(date);
  return Number.isNaN(then) ? null : Math.max(0, Math.floor((now - then) / 86_400_000));
}

const gemsIn = (offer) => offer?.contents.find((c) => c.item === 'gem')?.qty ?? null;

export function offersIn(shop, data, prices, now = new Date()) {
  const current = data.offers.filter((o) => hasStarted(o, now) && !hasEnded(o, now));
  if (shop === 'web') return current;
  const ownOffers = (prices.appOffers ?? []).filter((o) => hasStarted(o, now) && !hasEnded(o, now));
  const passes = prices.appPasses.flatMap(({ web, gems }) => {
    const offer = current.find((o) => o.id === web);
    return offer ? [{ ...offer, contents: offer.contents.map((c) => (c.item === 'gem' ? { ...c, qty: gems } : c)) }] : [];
  });
  return [...passes, ...ownOffers];
}

const isLimited = (offer) => !offer.rewards && Boolean(offer.to || offer.category === 'LIMITED_TIME');

export function limitedOffers(data, now = new Date()) {
  const packs = data.gemPacks.map((p) => ({ ...p, price: { money: p.price }, contents: [{ item: 'gem', qty: packGems(p) }] }));
  const end = ({ to }) => (to ? Date.parse(to) : Infinity);
  return [...packs, ...data.offers].filter((o) => isLimited(o) && hasStarted(o, now) && !hasEnded(o, now))
    .sort((a, b) => (end(a) === end(b) ? 0 : end(a) - end(b)));
}

export function timeLeft(to, now = new Date()) {
  const minutes = Math.max(1, Math.floor((new Date(to) - now) / 60_000));
  if (minutes < 60) return { unit: 'minute', count: minutes };
  return minutes < 1440 ? { unit: 'hour', count: Math.floor(minutes / 60) } : { unit: 'day', count: Math.floor(minutes / 1440) };
}

export function gemPacksIn(shop, data, prices, now = new Date()) {
  const passes = offersIn(shop, data, prices, now)
    .filter((o) => o.category === 'PASSES' && gemsIn(o) > 0)
    .map((o) => ({ id: o.id, name: o.name, nameJa: o.nameJa, gems: gemsIn(o), usd: o.price.money, first: false, daily: o.dailyGems > 0 }));
  const packs = shop === 'web'
    ? data.gemPacks.filter((p) => hasStarted(p, now) && !hasEnded(p, now))
      .map((p) => ({ id: p.id, name: p.name, nameJa: p.nameJa, gems: packGems(p), usd: p.price, first: p.firstPurchaseGems > 0, daily: false }))
    : [...prices.appPacks.map((p) => ({ id: `app-${p.gems}`, gems: p.gems, usd: p.USD, first: Boolean(p.first), daily: false })),
      ...offersIn(shop, data, prices, now).filter((o) => o.category !== 'PASSES' && o.price.money && o.contents.every((c) => c.item === 'gem'))
        .map((o) => ({ id: o.id, name: o.name, nameJa: o.nameJa, gems: gemsIn(o), usd: o.price.money, first: false, daily: false }))];
  return [...passes, ...packs];
}

export function gemRate(prices, currency) {
  const { gems, USD } = prices.appPacks.find((p) => p.gems === 3000 && !p.first);
  const price = priceIn(currency, USD, prices.tiers);
  return { gems, price, perGem: price.amount / gems };
}

export function addUp(contents, valueOf) {
  const rows = contents.map(({ item, qty }) => {
    const each = valueOf(item);
    return { item, qty, gems: isAmount(each) && isAmount(qty) ? each * qty : null };
  });
  const known = rows.filter((r) => r.gems !== null);
  return {
    rows,
    gems: known.length ? known.reduce((sum, r) => sum + r.gems, 0) : null,
    isMinimum: known.length > 0 && known.length < rows.length,
  };
}

export function splitPrice(contents, price, valueOf, gemPrice) {
  const total = new Map();
  for (const { item, qty } of contents) total.set(item, isAmount(qty) && total.get(item) !== null ? (total.get(item) ?? 0) + qty : null);
  const { rows, gems } = addUp([...total].map(([item, qty]) => ({ item, qty })), valueOf);
  const unknown = rows.filter((r) => r.gems === null);
  if (!isAmount(price) || unknown.length > 1 || rows.some((r) => !(r.qty > 0))) return rows.map(({ item, qty }) => ({ item, qty, each: null }));
  if (!unknown.length) return rows.map(({ item, qty, gems: value }) => ({ item, qty, each: gems > 0 ? (price * value) / gems / qty : null }));
  const left = Math.max(0, price - (gems ?? 0) * gemPrice);
  return rows.map(({ item, qty, gems: value }) => ({ item, qty, each: value === null ? left / qty : ((price - left) * value) / (gems || 1) / qty }));
}

const OUTFIT_PART = /^layered-armor-(.+)-layered-(?:head|chest|arms|waist|legs)$/;

export function groupOutfits(contents) {
  const grouped = new Map();
  for (const entry of contents) {
    const outfit = OUTFIT_PART.exec(entry.item)?.[1];
    if (!outfit) grouped.set(entry.item, entry);
    else if (grouped.has(`outfit-${outfit}`)) grouped.get(`outfit-${outfit}`).parts.push(entry.item);
    else grouped.set(`outfit-${outfit}`, { item: `outfit-${outfit}`, qty: 1, parts: [entry.item] });
  }
  return [...grouped.values()];
}

export function outfitValue(parts, valueOf) {
  const values = parts.map(valueOf);
  return values.includes(null) ? null : values.reduce((sum, value) => sum + value, 0);
}

export function itemPrices(offers, priceOf, valueOf, gemPrice) {
  const places = new Map();
  for (const offer of offers.filter((o) => !['PASSES', 'PREMIUM_QUESTS'].includes(o.category))) {
    for (const { item, each } of splitPrice(offer.contents, priceOf(offer), valueOf, gemPrice)) {
      if (item === 'gem' || each === null) continue;
      places.set(item, [...(places.get(item) ?? []), { offer, each }]);
    }
  }
  return [...places].map(([item, list]) => ({ item, places: list.sort((a, b) => a.each - b.each) }));
}

export function questMaterials(quest) {
  const materials = quest.rewards.filter((r) => r.rarity).sort((a, b) => b.rarity - a.rarity);
  return materials.map((r) => ({ ...r, share: 1 / materials.length / r.qty }));
}

export function questShares(rewards) {
  const kinds = rewards.reduce((sum, r) => sum + (r.kinds ?? 1), 0);
  return rewards.map((r) => ({ ...r, share: (r.kinds ?? 1) / kinds / r.qty }));
}

export function timesYourMoney(worth, price) {
  if (!isAmount(worth) || !(price > 0)) return null;
  const times = worth / price;
  return times < 1 ? Math.floor(times * 10 + 1e-9) / 10 : Math.round(times * 10) / 10;
}

export function webExtras(data, prices, now = new Date()) {
  const web = new Map(gemPacksIn('web', data, prices, now).map((p) => [p.id, p]));
  const bundles = (prices.appOffers ?? []).filter((o) => o.web && !hasEnded(o, now)).map((o) => ({ web: o.web, gems: gemsIn(o) }));
  return [...prices.appPasses, ...prices.appPacks, ...bundles]
    .filter((p) => web.has(p.web))
    .map((p) => ({ ...web.get(p.web), appGems: p.gems, extra: web.get(p.web).gems - p.gems }));
}

export function restoreValues(saved, items) {
  const known = new Set(items.map((i) => i.id));
  return new Map((Array.isArray(saved) ? saved : [])
    .filter((e) => e && known.has(e.id) && isAmount(e.gems))
    .map((e) => [e.id, e.gems]));
}

const VALUES_KEY = 'mhn-offer-value:item-values';
const COUNTED = new Set(['outfit', 'driftstone', 'driftgem', 'material-weapon-refining-parts', 'material-armor-refining-parts']);
const MATERIAL_ICONS = { 2: 'plate', 3: 'plate', 4: 'shell', 6: 'bone', 7: 'tail', 8: 'claw', 9: 'scalp', 10: 'hide', 11: 'scale', 20: 'blood', 23: 'wing' };
const MATERIAL_NAMES = [[/shell$/i, 'shell'], [/fur$|pelt$|mane$|locks$|whisker$/i, 'hide'], [/marrow$/i, 'bone'], [/spike$|stinger$/i, 'claw'], [/fin$/i, 'wing'], [/flux$/i, 'blood']];
const materialIcon = (r) => `m-${MATERIAL_ICONS[r.kind] ?? MATERIAL_NAMES.find(([name]) => name.test(r.name))?.[1] ?? 'part'}`;
const PASS_DAYS = 30;
const MORE_PLACES = 2;
const GEM_LOT = 100;
const LOTS = { gem: GEM_LOT, 'item-box-slot': 100, zenny: 1000 };
const PASS_PERKS = { 'prime-pass-perks': 'primePerks', 'extreme-pass-perks': 'extremePerks' };
const QUEST_KEY = 'mhn-offer-value:quest';
const SHOP_KEY = 'mhn-offer-value:shop';
const STALE_DAYS = 3;
const APP_STALE_DAYS = 7;

function initPage() {
  const $ = (id) => document.getElementById(id);
  let data;
  let prices;
  let itemsById;
  let values;
  let shop = load(SHOP_KEY) === 'app' ? 'app' : 'web';
  let rate;
  let quest = load(QUEST_KEY);
  const own = { rows: [{ item: '', qty: '1' }], price: '', unit: 'money' };

  function load(key) {
    try { return JSON.parse(localStorage.getItem(key) || 'null'); } catch { return null; }
  }

  function save(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch {}
  }

  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (key in node) node[key] = value;
      else node.setAttribute(key, value);
    }
    node.append(...children.filter((c) => c !== null && c !== undefined));
    return node;
  }

  const t = (key, fill = {}) => TEXT[settings.lang][key].replace(/\{(\w+)\}/g, (_, name) => fill[name] ?? '');
  const contentText = ({ item, qty }) => `${itemName(item)}${qty > 1 ? `\u00a0×\u00a0${number(qty)}` : ''}`;
  const nameOf = (thing) => (settings.lang === 'ja' && thing.nameJa) || thing.name || thing.contents?.map(contentText).join(', ') || t('gemsName', { gems: number(thing.gems) });
  const itemName = (id) => nameOf(itemsById.get(id) ?? { name: id });
  const number = (n, digits = 0) => n.toLocaleString('en', { maximumFractionDigits: digits });
  const valueOf = (id) => values.get(id) ?? itemsById.get(id)?.gemsPerUnit ?? null;
  const endOf = (time) => new Date(time).toLocaleString(settings.lang === 'ja' ? 'ja' : 'en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });

  const dayOf = (date, withYear = false) => new Date(date).toLocaleDateString(settings.lang === 'ja' ? 'ja' : 'en-GB', { ...(withYear ? { year: 'numeric' } : {}), month: 'long', day: 'numeric', timeZone: 'UTC' });

  const shortDay = (date) => new Date(date).toLocaleDateString(settings.lang === 'ja' ? 'ja' : 'en-GB', { month: 'short', day: 'numeric', timeZone: 'UTC' });

  const money = (amount) => new Intl.NumberFormat('en', { style: 'currency', currency: settings.currency }).format(amount);
  const localPrice = (usd) => priceIn(settings.currency, usd, prices.tiers);
  const offerPrice = ({ price }) => (price?.gems ? { amount: price.gems * rate.perGem, estimated: false } : localPrice(price?.money));
  function worthText(sum) {
    if (sum.gems === null) return '–';
    const worth = new Intl.NumberFormat('en', { style: 'currency', currency: settings.currency, minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(sum.gems * rate.perGem);
    return `${worth}${sum.isMinimum ? '+' : ''}`;
  }
  const priceText = (price) => (price ? `${price.estimated ? '≈' : ''}${money(price.amount)}` : t('notValued'));
  const currencyName = () => (settings.lang === 'ja' ? { EUR: 'ユーロ', JPY: '円' }[settings.currency] : settings.currency);
  const unitText = () => (settings.currency === 'JPY' ? '¥100' : money(1).replace(/[\d.,]/g, ''));

  const byName = (a, b) => a.text.localeCompare(b.text, settings.lang);
  function dropdown(props, items, value, pick) {
    const input = el('input', { type: 'text', ...props });
    const box = el('div', {}, input);
    const show = (chosen) => field.show(items.find((x) => x.value === chosen)?.text ?? '');
    const field = combobox(input, { none: () => t('noMatch'), items: () => items, pick: (chosen) => { show(chosen); pick(chosen); } });
    show(value);
    return box;
  }

  function link(url, text) {
    return /^https?:\/\//i.test(url) ? el('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text) : text;
  }

  function table(title, head, rows, notes = []) {
    const headRow = el('tr', {}, ...head.map((h) => {
      const [text, className = ''] = [h].flat();
      return el('th', { scope: 'col', className }, text);
    }));
    return el('div', { className: 'block' },
      el('table', {}, title ? el('caption', {}, title) : null, el('thead', {}, headRow), el('tbody', {}, ...rows)),
      notes.length ? el('div', { className: 'footnotes' }, ...notes.filter(Boolean).map((n) => el('p', {}, n))) : null);
  }

  function row(cells, className = '') {
    return el('tr', { className }, ...cells.map((c, i) => {
      const [content, cellClass = ''] = Array.isArray(c) ? c : [c];
      return i === 0 ? el('th', { scope: 'row', className: cellClass }, content) : el('td', { className: cellClass }, content);
    }));
  }

  const gemText = (gems, isMinimum = false) => (gems === null ? '–' : `${number(gems, 1)}${isMinimum ? '+' : ''}`);

  function contentsTable(sum) {
    const rows = sum.rows.map((r) => row([r.qty === null ? itemName(r.item) : `${itemName(r.item)} × ${number(r.qty)}`, gemText(r.gems), worthText(r)]));
    rows.push(row([t('total'), gemText(sum.gems, sum.isMinimum), worthText(sum)], 'total'));
    return table(null, [t('item'), t('gems'), t('value')], rows);
  }

  const leftText = ({ to }) => {
    const { unit, count } = timeLeft(to);
    return new Intl.NumberFormat(settings.lang === 'ja' ? 'ja' : 'en', { style: 'unit', unit, unitDisplay: 'long' }).format(count).replace(/(\d) (?=\p{Script=Han})/u, '$1');
  };
  const endText = (offer) => (offer.to ? t('endsIn', { left: leftText(offer), date: endOf(offer.to) }) : t('noEnd'));
  const limitText = ({ limit }) => (limit === 1 ? t('once') : limit ? t('times', { limit }) : '');

  function timesTile(times, plus = '') {
    const known = times !== null;
    return el('b', { className: `times number${known && times >= 1 ? ' good' : ''}` },
      el('span', { 'aria-hidden': 'true' }, known ? `${times.toFixed(1)}×${plus}` : '?'),
      known ? el('span', { className: 'unit', 'aria-hidden': 'true' }, t('theValue')) : null,
      known ? el('span', { className: 'unseen' }, `${t(plus ? 'timesAtLeast' : 'timesSpoken', { times: times.toFixed(1) })} `) : null);
  }

  const outfitName = ([part]) => itemName(part).replace(/\s+Layered\s+\w+$|・[^・]$/, '');

  function costRow(label, each, usual, lot = 1, one = t('each')) {
    const unit = lot > 1 ? t('perLot', { lot: number(lot) }) : one;
    return el('li', { className: usual === null ? 'no-usual' : '' }, el('span', {}, label),
      each === null ? null : el('b', { className: 'number' }, each === 0 ? t('free') : smallMoney(each * lot) + unit),
      usual === null ? null : el('span', { className: 'usual number' }, t('usually', { price: smallMoney(usual * lot) })));
  }

  function worthIn(contents) {
    const outfits = new Map(contents.filter((c) => c.parts).map((c) => [c.item, outfitValue(c.parts, valueOf)]));
    return (item) => (outfits.has(item) ? outfits.get(item) : valueOf(item));
  }

  function costList(offer, price) {
    const contents = groupOutfits(offer.contents);
    const worthOf = worthIn(contents);
    const costs = new Map(splitPrice(contents, price?.amount, worthOf, rate.perGem).map((r) => [r.item, r.each]));
    const isNamedByItem = !offer.name && contents.length === 1;
    return el('ul', { className: 'costs' }, ...contents.map(({ item, qty, parts }) => {
      const label = isNamedByItem ? t('oneCosts') : parts ? t('outfit', { name: outfitName(parts), parts: parts.length }) : contentText({ item, qty });
      const usual = worthOf(item);
      return costRow(label, costs.get(item) ?? null, usual === null ? null : usual * rate.perGem, LOTS[item] ?? 1, isNamedByItem ? '' : t('each'));
    }));
  }

  function offerItem({ offer, sum, price, times }) {
    return el('li', { className: 'offer' }, el('div', { className: 'offer-head' },
      timesTile(times, sum.isMinimum ? '+' : ''),
      el('h3', { className: 'title' }, nameOf(offer)),
      el('b', { className: 'price number' }, priceText(price)),
      el('span', { className: 'worth number' }, [offer.price?.gems ? t('gemsPrice', { gems: number(offer.price.gems) }) : '', sum.gems === null ? t('worthUnknown') : t('worthRange', { range: worthText(sum) }), limitText(offer)].filter(Boolean).join(' · ')),
      isLimited(offer) ? el('span', { className: 'ends' }, icon('timer'), el('span', {}, endText(offer))) : null),
    costList(offer, price));
  }

  const rateFacts = () => ({
    gems: number(rate.gems), price: priceText(rate.price),
  });

  function passItem(offer, plan) {
    const price = localPrice(offer.price?.money);
    const others = offer.contents.filter((c) => c.item !== 'gem' && !PASS_PERKS[c.item]).map((c) => `${itemName(c.item)} × ${number(c.qty)}`);
    const perks = offer.contents.filter((c) => PASS_PERKS[c.item]).map((c) => t(PASS_PERKS[c.item]));
    const gems = gemsIn(offer);
    const daily = offer.dailyGems ?? 0;
    return el('li', { className: 'pass' },
      el('span', { className: 'title' }, nameOf(offer)),
      el('b', { className: 'price number' }, priceText(price)),
      gems ? el('b', { className: 'gems' }, icon('gem'), el('span', {}, t(daily ? 'passDaily' : 'passGems', { gems: number(gems), now: number(gems - daily), each: number(daily / PASS_DAYS) }))) : null,
      el('span', { className: 'quiet' }, t('passAlso', { extras: [...others, ...perks].join(settings.lang === 'ja' ? '、' : ', ') })),
      gems && price ? el('ul', { className: 'costs' }, costRow(t('gems'), price.amount / gems, rate.perGem, GEM_LOT)) : null,
      gemsIn(plan) ? el('span', { className: 'quiet' }, t('passPlan', { gems: number(gemsIn(plan)) })) : null);
  }

  function passesSection() {
    const passes = offersIn(shop, data, prices).filter((o) => o.category === 'PASSES');
    const planOf = (offer) => passes.find((o) => o.id === offer.id.replace('web.', 'web.subs.') && o !== offer);
    const plans = new Set(passes.map(planOf));
    const list = passes.filter((o) => !plans.has(o));
    return list.length ? el('section', { className: 'passes', 'aria-labelledby': 'passesTitle' }, el('h2', { id: 'passesTitle' }, t('passesTitle')),
      el('p', { className: 'quiet' }, t('passesNote')), el('ul', { className: 'rows' }, ...list.map((o) => passItem(o, planOf(o))))) : null;
  }

  function looksSection() {
    const looks = prices.looks.filter((look) => look.sold || !hasEnded(look));
    const monthOf = (month) => new Date(`${month}-01`).toLocaleDateString(settings.lang === 'ja' ? 'ja' : 'en-GB', { year: 'numeric', month: 'long', timeZone: 'UTC' });
    const extras = ({ with: gifts }) => (gifts ? t('lookWith', { items: gifts.map(contentText).join(settings.lang === 'ja' ? '、' : ', '), worth: gemsInMoney(addUp(gifts, valueOf).gems) }) : '');
    const rows = looks.sort((a, b) => a.gems - b.gems).map((look) => ({ look, line: row([
      el('span', {}, nameOf(look), ...[extras(look), look.sold ? t('lookSold', { date: monthOf(look.sold) }) : endText(look)].filter(Boolean).map((text) => el('span', { className: 'small' }, text))),
      el('span', {}, el(look.sold ? 'span' : 'b', { className: look.sold ? 'quiet' : '' }, gemsInMoney(look.gems)), el('span', { className: 'small' }, t('gemsPrice', { gems: number(look.gems) })))]) }));
    const linesOf = (wanted) => rows.filter(({ look }) => wanted(look)).map(({ line }) => line);
    const withGems = offersIn('web', data, prices).flatMap((offer) => groupOutfits(offer.contents).filter((c) => c.parts).map((outfit) => ({ offer, outfit })));
    const webRows = withGems.map(({ offer, outfit }) => {
      const isFree = outfitCost(offer, outfit) === 0;
      const gems = number(gemsIn(offer) ?? 0);
      return row([
      el('span', {}, t('outfit', { name: outfitName(outfit.parts), parts: outfit.parts.length }), el('span', { className: 'small' }, t(isFree ? 'lookWebFree' : 'lookWeb', { gems, price: priceText(offerPrice(offer)) }))),
        isFree ? el('span', {}, el('b', {}, priceText(offerPrice(offer))), el('span', { className: 'small' }, t('gemsIncluded', { gems }))) : el('b', {}, outfitText(offer, outfit))]);
    });
    return rows.length + webRows.length ? el('section', { className: 'looks', 'aria-labelledby': 'looksTitle' }, el('h2', { id: 'looksTitle' }, t('looksTitle')), table(null, [t('item'), t('price')], [...linesOf((look) => !look.sold && !look.other), ...webRows, ...linesOf((look) => look.other), ...linesOf((look) => look.sold)])) : null;
  }

  function outfitCost(offer, outfit) {
    const contents = groupOutfits(offer.contents);
    return splitPrice(contents, offerPrice(offer)?.amount, worthIn(contents), rate.perGem).find((r) => r.item === outfit.item).each;
  }

  function outfitText(offer, outfit) {
    const cost = outfitCost(offer, outfit);
    return cost === null ? '–' : smallMoney(cost);
  }

  function appQuestsNow() {
    const now = (prices.appQuestsNow ?? []).filter((q) => !hasEnded(q));
    const costs = (q) => questShares(q.rewards).map(({ rarity, qty, share }) => el('li', { className: 'no-usual' },
      el('span', { className: `rarity r${rarity}` }, el('b', {}, t('rarity', { rarity })), `\u00a0×\u00a0${number(qty)}`), el('b', { className: 'number' }, gemsInMoney(q.gems * share) + t('each'))));
    return now.length ? el('section', { className: 'passes', 'aria-labelledby': 'questsNowTitle' }, el('h2', { id: 'questsNowTitle' }, t('questsNow')), el('p', { className: 'quiet' }, t('questsNowNote')),
      el('ul', { className: 'rows' }, ...now.map((q) => el('li', { className: 'pass' },
        el('span', { className: 'title' }, settings.lang === 'ja' && q.namesJa ? q.namesJa.join('、') : q.names.join(', ')),
        el('b', { className: 'price number' }, gemsInMoney(q.gems) + (q.names.length > 1 ? t('eachQuest') : '')),
        el('span', { className: 'quiet' }, `${t('gemsPrice', { gems: number(q.gems) })} · ${endText(q)}`),
        q.rewards ? el('ul', { className: 'costs' }, ...costs(q)) : el('span', { className: 'quiet' }, t('questsBelow')))))) : null;
  }

  function freshness() {
    if (shop === 'web') return t('webFreshness', { newest: dayOf(data.newestOffers), checked: dayOf(data.checked) });
    const days = daysSince(prices.appShopAsOf);
    return t(days > APP_STALE_DAYS ? 'appMayBeOld' : 'appFreshness', { date: dayOf(prices.appShopAsOf), days });
  }

  function offersTable() {
    const judged = (list) => list.map((offer) => {
      const sum = addUp(offer.contents, valueOf);
      const price = offerPrice(offer);
      const times = timesYourMoney(sum.gems === null ? null : sum.gems * rate.perGem, price?.amount);
      return { offer, sum, price, times: sum.isMinimum && times < 1 ? null : times };
    });
    const ratio = (e) => (e.price ? e.sum.gems / e.price.amount : 0);
    const limited = judged(shop === 'web' ? limitedOffers(data) : offersIn(shop, data, prices).filter(isLimited)).sort((a, b) => ratio(b) - ratio(a));
    const entries = judged(offersIn(shop, data, prices).filter((o) => !o.rewards && o.category !== 'PASSES' && !isLimited(o)));
    const valued = entries.filter((e) => e.sum.gems !== null).sort((a, b) => ratio(b) - ratio(a));
    const rest = entries.filter((e) => e.sum.gems === null);

    const nodes = [
      el('p', { className: 'quiet intro' }, freshness()),
      limited.length || valued.length ? el('p', { className: 'quiet intro' }, t(shop === 'app' ? 'introApp' : 'intro', rateFacts())) : null,
      limited.length ? el('section', { className: 'limited', 'aria-labelledby': 'limitedTitle' }, el('h2', { id: 'limitedTitle' }, t('limitedTitle')),
        el('ul', { className: 'rows offers' }, ...limited.map(offerItem))) : null,
      shop === 'app' ? looksSection() : null,
      shop === 'app' ? appQuestsNow() : null,
      passesSection(),
      valued.length ? el('h2', {}, t('alwaysTitle')) : null,
      valued.length ? el('ul', { className: 'rows offers' }, ...valued.map(offerItem)) : null,
      shop === 'app' ? el('p', { className: 'quiet' }, t('appOffers')) : null,
      details('explain', 'info', t('explain'), el('p', {}, t('rates', rateFacts())),
        el('p', {}, t('split')), el('p', {}, t('passApart')), el('p', {}, t('minimum')), settings.currency === 'USD' ? null : el('p', {}, t('localPrices', { currency: currencyName() })))].filter(Boolean);
    if (rest.length) {
      nodes.push(details('rest', 'unknown', t('withoutValue', { count: rest.length }), table(null, [t('offer'), t('price')], rest.map((e) => {
        const [first, ...others] = e.offer.contents;
        const sameAsName = !others.length && first && nameOf(e.offer).startsWith(itemName(first.item));
        const contents = e.offer.contents.map((c) => `${itemName(c.item)} × ${number(c.qty ?? 0)}`).join(settings.lang === 'ja' ? '、' : ', ');
        return row([el('span', {}, nameOf(e.offer), sameAsName ? null : el('span', { className: 'small' }, contents)), priceText(e.price)]);
      }))));
    }
    return nodes;
  }

  const smallMoney = (amount) => {
    const digits = settings.currency === 'JPY' ? (amount < 100 ? 1 : 0) : 2;
    return new Intl.NumberFormat('en', { style: 'currency', currency: settings.currency, minimumFractionDigits: digits, maximumFractionDigits: digits }).format(amount);
  };
  const twoLines = (key, gems) => el('span', { className: 'lines' }, el('span', {}, t(key)), ' ', el('span', {}, t('gemsName', { gems: number(gems) })));
  const gemsInMoney = (gems) => smallMoney(gems * rate.perGem);

  const questDates = () => ({ date: dayOf(prices.appQuest.asOf, true), saleDate: dayOf(prices.appQuest.saleAsOf, true) });
  const placesOf = () => itemPrices(['web', 'app'].flatMap((place) => offersIn(place, data, prices)), (o) => offerPrice(o)?.amount, valueOf, rate.perGem);
  const placeName = (offer) => (offer.id.startsWith('app.') ? t('inApp', { name: nameOf(offer) }) : nameOf(offer));

  function questTable() {
    const quests = offersIn('web', data, prices).filter((o) => o.rewards);
    if (!quests.length) return '';
    const section = el('section', { className: 'quests', 'aria-labelledby': 'questTitle' });
    const monster = (o) => nameOf(o).replace(/\s*(Premium Quest|プレミアムクエスト)\s*/, '').replace(/^【(.+?)(素材)?】.*$/, '$1');
    const materialName = (r, o) => (nameOf(r).startsWith(`${monster(o)} `) ? nameOf(r).slice(monster(o).length + 1) : nameOf(r));
    const body = el('div', { 'aria-live': 'polite' });
    const show = () => {
      const offer = quests.find((o) => o.id === quest) ?? quests[0];
      const web = localPrice(offer.price.money);
      const { gems, saleGems } = prices.appQuest;
      const answer = web.amount < gems * rate.perGem ? 'questWeb' : 'questApp';
      const extras = offer.rewards.filter((r) => !r.rarity).map((r) => `${number(r.qty)} ${nameOf(r)}`).join(settings.lang === 'ja' ? '、' : ', ');
      const zenny = offer.rewards.find((r) => r.id === 'ZENNY')?.qty * valueOf('zenny');
      const material = (r) => el('span', { className: `material r${Math.min(r.rarity, 6)}` }, icon(materialIcon(r)),
        el('span', {}, materialName(r, offer), el('span', { className: 'small' }, el('b', {}, t('rarity', { rarity: r.rarity })), ` · ${t('inQuest', { qty: number(r.qty) })}`)));
      const rows = questMaterials(offer).map((r) => row([material(r), smallMoney(web.amount * r.share), gemsInMoney(gems * r.share), gemsInMoney(saleGems * r.share)]));
      rows.unshift(row([t('wholeQuest'), priceText(web), gemsInMoney(gems), gemsInMoney(saleGems)], 'whole'));
      body.replaceChildren(
        offer.to ? el('p', { className: 'ends' }, icon('timer'), el('span', {}, endText(offer))) : '',
        el('p', { className: 'answer' }, [saleGems * rate.perGem < web.amount ? t('questSale') : '', t(answer)].filter(Boolean).join(settings.lang === 'ja' ? '' : ' ')),
        table(null, [t('costEach'), t('webShort'), twoLines('appShort', gems), twoLines('saleShort', saleGems)], rows, [t('questEstimate', questDates())]),
        details('questHow', 'info', t('questHow'), el('p', {}, t('questSplit')), el('p', {}, t('questRange', rateFacts())),
          el('p', {}, t('questExtras', { extras }) + (zenny > 0 ? ` ${t('questZenny', { gems: number(zenny) })}` : '')),
          el('p', {}, t('questAppPrice', questDates()))));
    };
    const choices = quests.map((o) => ({ value: o.id, text: monster(o), also: o.name })).sort(byName);
    const first = quests.some((o) => o.id === quest) ? quest : quests[0].id;
    const chooser = dropdown({ id: 'quest', 'aria-label': t('questTitle') }, choices, first, (id) => { quest = id; save(QUEST_KEY, quest); show(); });
    show();
    section.append(el('h2', { id: 'questTitle' }, t('questTitle')), chooser, body);
    return section;
  }

  function itemsTable() {
    const list = placesOf();
    if (!list.length) return '';
    const rows = list.map(({ item, places: [best, ...others] }) => {
      const lot = LOTS[item] ?? 1;
      return row([
        el('span', {}, contentText({ item, qty: lot }), el('span', { className: 'small' }, placeName(best.offer)),
          ...others.slice(0, MORE_PLACES).map((p) => el('span', { className: 'small' }, `${placeName(p.offer)}: ${smallMoney(p.each * lot)}`))),
        [smallMoney(best.each * lot), 'gain'], valueOf(item) === null ? '–' : gemsInMoney(valueOf(item) * lot)]);
    });
    return details('items', 'tag', t('itemPrices'), table(null, [t('item'), t('cheapest'), t('withGems')], rows, [t('itemPricesNote')]));
  }

  function packsTable() {
    const unit = moneyUnit(settings.currency);
    const packs = gemPacksIn(shop, data, prices).map((p) => ({ ...p, price: localPrice(p.usd) }))
      .map((p) => ({ ...p, per: (p.gems / p.price.amount) * unit })).sort((a, b) => b.per - a.per);
    return details('packs', 'gem', t('packs'), table(null, [t('pack'), t('gems'), t('price'), t('perMoney', { unit: unitText() })],
      packs.map((p) => row([`${nameOf(p)}${p.first ? '*' : ''}${p.daily ? '**' : ''}`, number(p.gems), priceText(p.price), number(p.per, unit === 1 ? 0 : 1)])),
      [t('first'), t('daily')]));
  }

  function extrasTable() {
    const extras = webExtras(data, prices);
    if (!extras.length) return '';
    const percent = Math.max(...extras.map((p) => Math.floor((p.extra / p.appGems) * 100)));
    const rows = extras.map((p) => row([nameOf(p), priceText(localPrice(p.usd)), number(p.appGems), number(p.gems),
      [`+${number(p.extra)}`, 'gain']]));
    return details('extra', 'gift', t('extra', { percent }), table(null, [t('item'), t('price'), t('appGems'), t('webGems'), t('extraGems')], rows, [t('extraNote'), t('extraOnly')]));
  }

  const unfolded = new Set();
  function details(id, image, title, ...children) {
    const node = el('details', { open: unfolded.has(id), 'data-menu': MENU[settings.lang][id] ?? '' }, el('summary', {}, icon(image), el('span', { className: 'name' }, title), icon('down')), ...children);
    node.addEventListener('toggle', () => { if (node.open) unfolded.add(id); else unfolded.delete(id); });
    return node;
  }

  function readNumber(input) {
    const { value, error, whole, decimal } = parseAmount(input.value);
    if (error) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
    return { value, message: error ? t(error, { whole, decimal }) : '' };
  }

  function itemValues() {
    const rows = data.items.map((item) => {
      const input = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', id: `value-${item.id}`, value: toInputText(valueOf(item.id)), 'aria-label': `${nameOf(item)}: ${t('gemsEach')}` });
      const error = el('span', { className: 'error', role: 'alert' });
      const mark = el('span', { className: 'small' }, values.has(item.id) ? t('yourValue') : '');
      input.addEventListener('input', () => {
        const { value, message } = readNumber(input);
        error.textContent = message;
        if (value === null || value === item.gemsPerUnit) values.delete(item.id);
        else values.set(item.id, value);
        mark.textContent = values.has(item.id) ? t('yourValue') : '';
        save(VALUES_KEY, [...values].map(([id, gems]) => ({ id, gems })));
        drawTables();
        drawOwnResult();
      });
      const note = settings.lang === 'ja' ? item.noteJa : item.note;
      return row([el('span', {}, nameOf(item), note ? el('span', { className: 'small' }, note) : null), el('span', {}, input, mark, error)]);
    });
    const reset = el('button', { type: 'button', className: 'button' }, icon('back'), t('reset'));
    reset.addEventListener('click', () => {
      values.clear();
      save(VALUES_KEY, []);
      draw();
    });
    return details('values', 'edit', t('itemValues', { count: data.items.length }), el('p', {}, t('itemValuesNote')), table(null, [t('item'), t('gemsEach')], rows), reset);
  }

  function ownOffer() {
    const body = el('tbody');
    const choices = data.items.filter((i) => valueOf(i.id) !== null || COUNTED.has(i.id)).map((i) => ({ value: i.id, text: nameOf(i), also: i.name })).sort(byName);

    const addRow = (entry) => {
      const item = dropdown({ 'aria-label': t('item'), placeholder: t('chooseItem') }, choices, entry.item, (id) => { entry.item = id; drawOwnResult(); });
      const qty = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: entry.qty, 'aria-label': t('quantity') });
      const remove = el('button', { type: 'button', className: 'round', 'aria-label': t('remove') }, icon('close'));
      const line = row([item, qty, remove]);
      qty.addEventListener('input', () => { entry.qty = qty.value; readNumber(qty); drawOwnResult(); });
      remove.addEventListener('click', () => {
        own.rows.splice(own.rows.indexOf(entry), 1);
        line.remove();
        drawOwnResult();
        add.focus();
      });
      body.append(line);
      return item.firstChild;
    };

    const add = el('button', { type: 'button', className: 'button' }, icon('plus'), t('addItem'));
    add.addEventListener('click', () => {
      const entry = { item: '', qty: '1' };
      own.rows.push(entry);
      addRow(entry).focus();
      drawOwnResult();
    });
    own.rows.forEach(addRow);

    const price = el('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: own.price, id: 'ownPrice' });
    price.addEventListener('input', () => { own.price = price.value; drawOwnResult(); });
    const unit = dropdown({ id: 'ownUnit' }, [{ value: 'money', text: settings.currency }, { value: 'gems', text: t('gems') }], own.unit, (chosen) => { own.unit = chosen; drawOwnResult(); });

    return details('own', 'calculator', t('own'), el('p', {}, t('ownNote')),
      el('div', { className: 'own-price' }, el('div', {}, el('label', { htmlFor: 'ownPrice' }, t('ownPrice')), price), el('div', {}, el('label', { htmlFor: 'ownUnit' }, t('paidIn')), unit)),
      el('table', {}, el('thead', {}, el('tr', {}, ...[t('item'), t('quantity'), ''].map((h) => el('th', { scope: 'col' }, h)))), body),
      add, el('div', { id: 'ownResult', 'aria-live': 'polite' }));
  }

  function ownPrices(contents, price) {
    const inMoney = own.unit === 'money';
    const elsewhere = new Map(placesOf().map((i) => [i.item, i.places[0]]));
    const rows = splitPrice(contents, price, valueOf, inMoney ? rate.perGem : 1).filter((r) => r.each !== null && r.item !== 'gem').map(({ item, each }) => {
      const best = elsewhere.get(item);
      return row([itemName(item), each === 0 ? t('freeWithRest') : inMoney ? smallMoney(each) : gemsInMoney(each),
        best ? el('span', {}, smallMoney(best.each), el('span', { className: 'small' }, placeName(best.offer))) : '–']);
    });
    const repeatsThePrice = contents.length === 1 && contents[0].qty === 1 && !elsewhere.has(contents[0].item);
    return rows.length && !repeatsThePrice ? table(null, [t('item'), t('hereEach'), t('cheapestWeb')], rows) : '';
  }

  function drawOwnResult() {
    const contents = own.rows.filter((r) => r.item).map((r) => ({ item: r.item, qty: parseAmount(r.qty).value }));
    const { value, message } = readNumber($('ownPrice'));
    const nodes = [];
    if (message) nodes.push(el('p', { className: 'error' }, message));
    if (contents.length) {
      const sum = addUp(contents, valueOf);
      if (value === null) nodes.push(el('p', {}, t('ownNeedsPrice')));
      else {
        const worth = sum.gems === null ? null : sum.gems * (own.unit === 'money' ? rate.perGem : 1);
        const paid = own.unit === 'money' ? money(value) : `${number(value, 1)} ${t('gems')} (${gemsInMoney(value)})`;
        nodes.push(el('p', { className: 'own-verdict' }, ...(worth === null ? [paid] : [timesTile(timesYourMoney(worth, value), sum.isMinimum ? '+' : ''),
          t('paidPrice', { price: paid, worth: t('worthRange', { range: own.unit === 'money' ? worthText(sum) : `${gemText(sum.gems, sum.isMinimum)} ${t('gems')}` }) })])));
        if (own.unit === 'gems') nodes.push(el('p', { className: 'quiet' }, t('gemsAtRegular')));
        nodes.push(ownPrices(contents, value));
      }
      if (sum.gems !== null) nodes.push(contentsTable(sum));
    }
    $('ownResult').replaceChildren(...nodes);
  }

  function drawTables() {
    rate = gemRate(prices, settings.currency);
    shownEnds = endsNow();
    const age = daysSince(data.checked);
    const isStale = age > STALE_DAYS;
    $('webDate').textContent = t('updatedOn', { date: shortDay(data.newestOffers) });
    $('appDate').textContent = t('updatedOn', { date: shortDay(prices.appShopAsOf) });
    $('tables').replaceChildren(
      ...(isStale ? [el('p', { className: 'notice' }, t('stale', { days: age }))]
        : data.newSince ? [el('p', { className: 'notice' }, t('newOffers', { date: dayOf(data.newSince) }))] : []),
      ...offersTable(), questTable(), itemsTable(), extrasTable(), packsTable());
  }

  function drawFooter() {
    const converted = settings.currency === 'USD' ? t('usd') : t('converted', { currency: currencyName() });
    const helpPages = [...new Set(data.items.filter((i) => i.gemsPerUnit !== null).map((i) => i.source))].filter((s) => /^https/.test(s));
    const sources = [
      link(data.offers[0]?.source ?? '', t('webStore')),
      ...helpPages.map((url, i) => link(url, t(i === 0 ? 'itemHelp' : 'materialHelp'))),
      ...prices.sources.map((s) => link(s.url, nameOf(s))),
    ];
    $('footer').replaceChildren(
      el('p', {}, [t('checked', { date: data.checked }), converted].join(settings.lang === 'ja' ? '' : ' ')),
      details('sources', 'links', t('sources'), el('ul', {}, ...sources.map((s) => el('li', {}, s)))));
  }

  function smoothly(change) {
    if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(change);
    else change();
  }

  let shownEnds = '';
  const endsNow = () => [...limitedOffers(data), ...offersIn('app', data, prices).filter(isLimited), ...offersIn('web', data, prices).filter((o) => o.rewards)].map((o) => `${o.id} ${endText(o)}`).join();
  function followTime() {
    if (!document.hidden && document.activeElement?.id !== 'quest' && shownEnds !== endsNow()) drawTables();
  }

  let drawnCurrency = settings.currency;
  function draw() {
    if (drawnCurrency !== settings.currency && own.unit === 'money') own.price = '';
    drawnCurrency = settings.currency;
    drawTables();
    $('tools').replaceChildren(ownOffer(), itemValues());
    drawOwnResult();
    drawFooter();
  }

  async function read(url) {
    const response = await fetch(url, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
    return response.json();
  }

  function showFailure() {
    $('loading').className = 'notice';
    $('loading').textContent = t('failed');
    $('footer').hidden = true;
  }

  Promise.all([read('data/offers.json'), read('data/shop-prices.json')]).then(([offers, shopPrices]) => {
    data = offers;
    prices = shopPrices;
    itemsById = new Map(data.items.map((i) => [i.id, i]));
    values = restoreValues(load(VALUES_KEY), data.items);
    draw();
    $('loading').hidden = true;
    for (const radio of document.querySelectorAll('input[name="shop"]')) {
      radio.checked = radio.value === shop;
      radio.addEventListener('change', () => { shop = radio.value; save(SHOP_KEY, shop); smoothly(() => { drawTables(); drawOwnResult(); }); });
    }
    setInterval(followTime, 60_000);
    document.addEventListener('visibilitychange', followTime);
    document.addEventListener('site-settings', draw);
  }).catch((error) => {
    console.warn(error);
    showFailure();
    document.addEventListener('site-settings', showFailure);
  });
}

if (typeof document !== 'undefined') initPage();
