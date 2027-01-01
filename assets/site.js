/* Language, currency and colors for every page, chosen once at the top and remembered in this browser.
 *
 * A page needs <div id="siteSettings"></div> in its header and
 *   <script type="module" src="assets/site.js"></script>
 * Text: put the Japanese beside the English, <p data-ja="日本語">English</p>. For an aria-label use data-ja-label.
 * Everything else: listen for "site-settings" on document. event.detail is {lang, currency}; <html lang> is set too.
 */

export const LANGUAGES = { en: 'English', ja: '日本語' };
export const THEMES = { snow: ['Snow', 'スノー', 'sun'], volcano: ['Volcano', 'ボルケーノ', 'moon'] };   // [name, in Japanese, icon]
export const CURRENCIES = { USD: 'USD $', EUR: 'EUR €', JPY: 'JPY ¥' };

/** A first guess for a new visitor. The timezone tells more about someone's money than the language does. */
export function guessSettings(language = 'en', timeZone = '') {
  const lang = /^ja\b/i.test(language) ? 'ja' : 'en';
  const euro = /^Europe\//.test(timeZone) && !/London|Belfast|Jersey|Guernsey|Isle_of_Man/.test(timeZone);
  return { lang, currency: timeZone === 'Asia/Tokyo' || lang === 'ja' ? 'JPY' : euro ? 'EUR' : 'USD' };
}

/** Saved choices win over the guess, as long as they are choices the site still has. */
export function mergeSettings(guess, saved) {
  return {
    lang: Object.hasOwn(LANGUAGES, saved?.lang ?? '') ? saved.lang : guess.lang,
    currency: Object.hasOwn(CURRENCIES, saved?.currency ?? '') ? saved.currency : guess.currency,
  };
}

const REPOSITORY = 'https://github.com/zisisp/hunter-time-calculator';

export const contactLinks = (page) => ({
  bug: `${REPOSITORY}/issues/new?${new URLSearchParams({ template: 'bug.yml', page })}`,
  forum: `${REPOSITORY}/discussions`,
});

export function versionText({ version, updated }) {
  const day = (locale) => new Date(updated).toLocaleDateString(locale, { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return { en: `Version ${version}, updated ${day('en-GB')}`, ja: `バージョン${version}（${day('ja')}更新）` };
}

const KEY = 'mhn-helper:settings';
export const settings = { lang: 'en', currency: 'USD' };   // and theme, once the visitor has chosen one; until then it is Snow

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* the choice lasts until the page closes */ }
}

function translatePage() {
  document.documentElement.lang = settings.lang;
  const swap = (selector, attribute, get, set) => {
    for (const node of document.querySelectorAll(selector)) {
      const saved = `${attribute}En`;
      node.dataset[saved] ??= get(node).trim();
      set(node, settings.lang === 'ja' ? node.dataset[attribute] : node.dataset[saved]);
    }
  };
  swap('[data-ja]', 'ja', (n) => n.textContent, (n, text) => { n.textContent = text; });
  swap('[data-ja-label]', 'jaLabel', (n) => n.getAttribute('aria-label') ?? '', (n, text) => n.setAttribute('aria-label', text));
}

function apply() {
  translatePage();
  document.dispatchEvent(new CustomEvent('site-settings', { detail: { ...settings } }));
}

const SVG = 'http://www.w3.org/2000/svg';

/** An icon from assets/icons/icons.svg, hidden from screen readers because text beside it says the same. */
export function icon(name, className = 'icon') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `${new URL('icons/icons.svg', import.meta.url).href}#${name}`);
  svg.append(use);
  return svg;
}

const node = (tag, props = {}, ...children) => {
  const made = Object.assign(document.createElement(tag), props);
  made.append(...children);
  return made;
};
const bilingual = (tag, text, ja, props = {}) => {
  const made = node(tag, { textContent: text, ...props });
  made.dataset.ja = ja;
  return made;
};

/** Radio buttons drawn as one bar. options: {value: text} */
function segments(name, legend, legendJa, options) {
  const bar = node('div', { className: 'segments' }, ...Object.entries(options).map(([value, text]) => {
    const input = node('input', { type: 'radio', name: `site-${name}`, value, checked: value === settings[name] });
    input.addEventListener('change', () => {
      settings[name] = value;
      save();
      apply();
    });
    return node('label', {}, input, node('span', { textContent: text }));
  }));
  return node('fieldset', {}, bilingual('legend', legend, legendJa), bar);
}

/** Buttons with data-sheet="id" open that <dialog>. A tap outside it, the close button and Esc close it. */
function wireSheets() {
  document.addEventListener('click', (event) => {
    const { target } = event;
    const opener = target.closest?.('[data-sheet]');
    if (opener) document.getElementById(opener.dataset.sheet).showModal();
    else if (target.closest?.('[data-close]') || target.matches?.('dialog.sheet')) {
      const sheet = target.closest('dialog');
      const box = sheet.getBoundingClientRect(), { clientX: x, clientY: y } = event;
      if (target !== sheet || x < box.left || x > box.right || y < box.top || y > box.bottom) sheet.close();
    }
  });
}

const themeNow = () => document.documentElement.dataset.theme;

/** Colors the phone's own status bar like the page. */
function colorBrowser() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue(themeNow() === 'snow' ? '--parchment' : '--ground').trim());
}

/** Fades every color at once where the browser can. */
function setTheme(theme) {
  const root = document.documentElement;
  const change = () => { root.dataset.theme = theme; colorBrowser(); };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  root.classList.add('recolor');
  document.startViewTransition(change).finished.finally(() => root.classList.remove('recolor'));
}

function themeChoice() {
  const bar = node('div', { className: 'segments' }, ...Object.entries(THEMES).map(([value, [text, ja, image]]) => {
    const input = node('input', { type: 'radio', name: 'site-theme', value, checked: value === themeNow() });
    input.addEventListener('change', () => { settings.theme = value; save(); setTheme(value); });
    return node('label', {}, input, node('span', {}, icon(image), bilingual('b', text, ja)));
  }));
  return node('fieldset', {}, bilingual('legend', 'Colors', '配色'), bar);
}

function buildControls() {
  const box = document.getElementById('siteSettings');
  if (!box) return;
  const labelled = (props, label, labelJa, name) => {
    const button = node('button', { type: 'button', className: 'round', ...props }, icon(name));
    button.setAttribute('aria-label', label);
    button.dataset.jaLabel = labelJa;
    return button;
  };
  const open = labelled({}, 'Settings', '設定', 'gear');
  open.dataset.sheet = 'settingsSheet';
  const close = labelled({}, 'Close', '閉じる', 'close');
  close.dataset.close = '';
  const title = bilingual('h2', 'Settings', '設定', { id: 'settingsTitle' });
  const sheet = node('dialog', { className: 'sheet', id: 'settingsSheet' },
    node('div', { className: 'sheet-head' }, title, close),
    segments('currency', 'Currency', '通貨', CURRENCIES),
    segments('lang', 'Language', '言語', LANGUAGES),
    themeChoice());
  sheet.setAttribute('aria-labelledby', 'settingsTitle');
  box.replaceChildren(open);
  document.body.append(sheet);
}

function buildContact() {
  const community = document.querySelector('.community');
  if (!community) return;
  const links = contactLinks(document.querySelector('.tabs a[aria-current] span')?.textContent.trim() ?? '');
  const chip = (href, image, text, ja) => node('li', {},
    node('a', { className: 'chip', href, target: '_blank', rel: 'noopener' }, icon(image), bilingual('span', text, ja)));
  community.after(node('aside', { className: 'community contact' },
    bilingual('p', 'Found a bug or have an idea? Posting needs a free GitHub account.', '不具合・アイデアはこちら（要GitHubアカウント、無料）'),
    node('ul', {},
      chip(links.bug, 'bug', 'Report a bug', '不具合を報告'),
      chip(links.forum, 'chat', 'Forum', 'フォーラム'))));
}

async function showVersion() {
  const foot = document.querySelector('.page-foot');
  if (!foot) return;
  try {
    const response = await fetch(new URL('../data/site.json', import.meta.url), { cache: 'no-cache' });
    if (!response.ok) return;
    const { en, ja } = versionText(await response.json());
    foot.append(bilingual('span', en, ja, { className: 'site-version' }));
    translatePage();
  } catch {
    return;
  }
}

function buildToTop() {
  const button = node('button', { type: 'button', className: 'round to-top' }, icon('down'));
  button.setAttribute('aria-label', 'Back to top');
  button.dataset.jaLabel = 'ページの先頭へ';
  button.addEventListener('click', () => {
    const title = document.querySelector('h1');
    title.tabIndex = -1;
    title.focus({ preventScroll: true });
    scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  const update = () => button.classList.toggle('shown', scrollY > innerHeight / 2);
  addEventListener('scroll', update, { passive: true });
  addEventListener('resize', update);
  document.body.append(button);
  update();
}

if (typeof document !== 'undefined') {
  Object.assign(settings, mergeSettings(
    guessSettings(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone), readSaved()));
  const { theme } = readSaved() ?? {};
  if (Object.hasOwn(THEMES, theme ?? '')) settings.theme = theme;
  colorBrowser();
  buildControls();
  buildContact();
  buildToTop();
  showVersion();
  wireSheets();
  apply();
}
