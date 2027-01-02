import { settings, icon, node } from './site.js';
import { comboSeconds } from './build-model.js';
import { CHOICES } from './storage.js';

const $ = (id) => document.getElementById(id);
const TEXT = {
  en: {
    basic: 'Basic moves', move: 'Move', hits: 'Hits', total: 'Total', after: (x) => `after ${x}`, times: (n) => (n === 1 ? '1 spin' : `${n} spins`), number: (n) => `part ${n}`,
    kinds: { normal: 'Normal', long: 'Long', wide: 'Wide', element: 'Element phial', impact: 'Impact phial', 'lv-0': 'No melody', 'lv-1': '1 melody', 'lv-2': '2 melodies', 'lv-3': '3 melodies', 'charge-1': 'Short charge', 'charge-2': 'Full charge' },
    combos: 'Combos the calculator counts with', combo: 'Combo', seconds: 'Seconds', measured: 'speed compared with the others measured by a player', guessed: 'The seconds are our estimate from the times of real hunts, because nobody has published them. If you have timed a combo, tell us in the forum.', counter: 'after a dodge, block or parry', basicStyle: 'No style',
    lance: 'Combo speeds of the lance: measured by the player tsukka,', shells: 'Shells and explosions do fixed damage by weapon grade, so attack and element do not change them.', gun: 'The calculator fires every ammo type of the gun in turn, timed by its real recoil and reload and by the speed of real hunts.', noStyles: (l) => `Nobody has published the moves of the styles ${l.join(' and ')}.`, failed: 'The data could not be loaded.',
  },
  ja: {
    basic: '基本の技', move: '技', hits: 'ヒット', total: '合計', after: (x) => `${x}の後`, times: (n) => `${n}回転`, number: (n) => `${n}段目`,
    kinds: { normal: '通常型', long: '放射型', wide: '拡散型', element: '強属性ビン', impact: '榴弾ビン', 'lv-0': '旋律なし', 'lv-1': '旋律1つ', 'lv-2': '旋律2つ', 'lv-3': '旋律3つ', 'charge-1': '溜め途中', 'charge-2': '最大溜め' },
    combos: '計算に使うコンボ', combo: 'コンボ', seconds: '秒', measured: '他のコンボとの速さの比はプレイヤーの計測値', guessed: '秒数は公開されていないため、実際の討伐タイムからの推定値です。実際に計測した方は、フォーラムで教えてください。', counter: '回避、ガード、受け流しの後', basicStyle: 'スタイルなし',
    lance: 'ランスのコンボの速さ：tsukkaさんの計測', shells: '砲撃と爆発は武器グレードごとの固定ダメージで、攻撃力と属性値の影響を受けません。', gun: '銃の全弾種を順に撃ち、実際の反動とリロードの時間と、実際の討伐タイムから計算します。', noStyles: (l) => `スタイル「${l.join('」「')}」の技は公開されていません。`, failed: 'データを読み込めませんでした。',
  },
};
let db, japanese = {}, type = null, open = false;

const T = () => TEXT[settings.lang] ?? TEXT.en;
const say = (name) => (settings.lang === 'ja' && japanese[name]) || name;
const small = (...texts) => texts.filter(Boolean).map((textContent) => node('small', { className: 'small', textContent }));
const table = (heads, rows) => node('table', {}, node('thead', {}, node('tr', {}, ...heads.map((textContent) => node('th', { scope: 'col', textContent })))), node('tbody', {}, ...rows));
const sumOf = (hits) => Math.round(hits.reduce((sum, [mv, n = 1]) => sum + mv * n, 0) * 10) / 10;

function moveRows(moves) {
  const t = T(), keyOf = (m) => [m.name, m.kind, m.after, m.times].join('|'), count = new Map(), nth = new Map();
  for (const m of moves) count.set(keyOf(m), (count.get(keyOf(m)) ?? 0) + 1);
  return moves.map((m) => {
    const key = keyOf(m), n = (nth.get(key) ?? 0) + 1;
    nth.set(key, n);
    return node('tr', {}, node('td', {}, say(m.name), ...small(t.kinds[m.kind], m.after && t.after(say(m.after)), m.times && t.times(m.times), count.get(key) > 1 && t.number(n))),
      node('td', { textContent: m.hits.filter(([mv]) => mv).map(([mv, times]) => (times ? `${mv} × ${times}` : mv)).join(' + ') }), node('td', {}, node('b', { textContent: sumOf(m.hits) })));
  });
}

function comboRows(combos) {
  const t = T(), styles = db.types.find((x) => x.key === type).styles;
  return combos.map((c) => node('tr', {}, node('td', {}, c.names.map(say).join(' → '), ...small([c.style ? say(styles[c.style - 1]) : t.basicStyle, t.kinds[c.v], c.counter && t.counter, c.pace && t.measured].filter(Boolean).join(', '))),
    node('td', { textContent: Math.round(c.mv) }), node('td', { textContent: `≈ ${comboSeconds(db, type, c).toFixed(1)}` })));
}

function draw() {
  const t = T(), { moves, combos } = db.combos[type], { styles } = db.types.find((x) => x.key === type), out = [];
  const focus = document.activeElement?.dataset?.type;
  $('types').replaceChildren(...db.types.map(({ key, name }) => {
    const button = node('button', { type: 'button', title: say(name), onclick: () => { type = key; history.replaceState(null, '', `#${key}`); draw(); } }, icon(`w-${key}`));
    button.dataset.type = key;
    button.setAttribute('aria-label', say(name));
    button.setAttribute('aria-pressed', String(key === type));
    return button;
  }));
  if (focus) $('types').querySelector(`[data-type="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
  out.push(node('h2', { textContent: say(db.types.find((x) => x.key === type).name) }));
  for (const style of [0, 1, 2]) {
    const own = moves.filter((m) => m.style === style);
    if (own.length) out.push(node('h3', { textContent: style ? say(styles[style - 1]) : t.basic }), table([t.move, t.hits, t.total], moveRows(own)));
  }
  if (type === 'lance') out.push(node('p', { className: 'note' }, `${t.lance} `, node('a', { href: 'https://note.com/tsukka_mh_lance/n/n377190a31b16', target: '_blank', rel: 'noopener', textContent: 'note.com' })));
  if (type === 'gunlance') out.push(node('p', { className: 'note', textContent: t.shells }));
  if (!moves.some((m) => m.style)) out.push(node('p', { className: 'note', textContent: t.noStyles(styles.map(say)) }));
  if (combos.length) {
    const box = node('details', { open }, node('summary', {}, icon('timer'), node('span', { className: 'name', textContent: t.combos }), icon('down')), node('p', { textContent: t.guessed }), table([t.combo, t.total, t.seconds], comboRows(combos)));
    box.addEventListener('toggle', () => { open = box.open; });
    out.push(box);
  } else out.push(node('p', { className: 'note', textContent: t.gun }));
  $('list').replaceChildren(...out);
}

const lastChoice = () => { try { return JSON.parse(localStorage.getItem(CHOICES.build) || '{}') ?? {}; } catch { return {}; } };
const known = (key) => (db.types.some((x) => x.key === key) ? key : null);
const load = async (path) => { const r = await fetch(path); if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.json(); };

try {
  [db, japanese] = await Promise.all([load('data/mhn.json'), load('data/names-ja.json').catch(() => ({}))]);
  const fromAddress = () => known(location.hash.slice(1).split('/')[0]);
  const last = lastChoice(), cameFrom = location.hash.split('/').slice(1).join('/') || last.weapon;
  if (typeof cameFrom === 'string' && cameFrom && $('back')) $('back').href = `build.html#${cameFrom}`;
  type = fromAddress() ?? known(last.type) ?? db.types[0].key;
  draw();
  document.addEventListener('site-settings', draw);
  addEventListener('hashchange', () => { type = fromAddress() ?? type; draw(); });
} catch (error) {
  console.error(error);
  $('list').replaceChildren(node('p', { className: 'note', textContent: T().failed }));
}
