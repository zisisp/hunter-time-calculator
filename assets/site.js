import { CHOICES, remember } from './storage.js';
import { buildSectionMenu } from './sections.js';

export const LANGUAGES = { en: 'English', ja: '日本語' };
export const THEMES = ['snow', 'volcano'];
export const CURRENCIES = { USD: ['$', 'US dollars', '米ドル'], EUR: ['€', 'Euros', 'ユーロ'], JPY: ['¥', 'Japanese yen', '日本円'] };

export function guessSettings(language = 'en', timeZone = '') {
  const lang = /^ja\b/i.test(language) ? 'ja' : 'en';
  const euro = /^Europe\//.test(timeZone) && !/London|Belfast|Jersey|Guernsey|Isle_of_Man/.test(timeZone);
  return { lang, currency: timeZone === 'Asia/Tokyo' || lang === 'ja' ? 'JPY' : euro ? 'EUR' : 'USD' };
}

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

const KEY = CHOICES.settings;
export const settings = { lang: 'en', currency: 'USD' };

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
}

const save = () => remember(KEY, JSON.stringify(settings));

export function translatePage() {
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

export function icon(name, className = 'icon') {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', className);
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG, 'use');
  use.setAttribute('href', `${new URL('icons/icons.svg', import.meta.url).href}#${name}`);
  svg.append(use);
  return svg;
}

export const node = (tag, props = {}, ...children) => {
  const made = Object.assign(document.createElement(tag), props);
  made.append(...children);
  return made;
};
export const bilingual = (tag, text, ja, props = {}) => {
  const made = node(tag, { textContent: text, ...props });
  made.dataset.ja = ja;
  return made;
};

function buildCurrencyChoice() {
  const box = document.getElementById('currencyChoice');
  if (!box) return;
  const choices = Object.entries(CURRENCIES).map(([value, [symbol, name, nameJa]]) => {
    const input = node('input', { type: 'radio', name: 'site-currency', value, checked: value === settings.currency });
    input.setAttribute('aria-label', name);
    input.dataset.jaLabel = nameJa;
    input.addEventListener('change', () => {
      settings.currency = value;
      save();
      apply();
    });
    return node('label', {}, input, node('span', { textContent: symbol }));
  });
  box.append(...choices);
}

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

function colorBrowser() {
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.documentElement).getPropertyValue(themeNow() === 'snow' ? '--parchment' : '--ground').trim());
}

function setTheme(theme) {
  const root = document.documentElement;
  const change = () => { root.dataset.theme = theme; colorBrowser(); };
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return change();
  root.classList.add('recolor');
  document.startViewTransition(change).finished.finally(() => root.classList.remove('recolor'));
}

export function roundButton(label, labelJa, image) {
  const button = node('button', { type: 'button', className: 'round' }, icon(image));
  button.setAttribute('aria-label', label);
  button.dataset.jaLabel = labelJa;
  return button;
}

function languageButton() {
  const button = bilingual('button', LANGUAGES.ja, LANGUAGES.en, { type: 'button', className: 'round language' });
  button.setAttribute('aria-label', '日本語に切り替え');
  button.dataset.jaLabel = 'Switch to English';
  const nameOtherLanguage = () => { button.lang = settings.lang === 'ja' ? 'en' : 'ja'; };
  button.addEventListener('click', () => {
    settings.lang = button.lang;
    save();
    nameOtherLanguage();
    apply();
  });
  nameOtherLanguage();
  return button;
}

function darkColorsButton() {
  const button = roundButton('Dark colors', 'ダークカラー', 'moon');
  const draw = (theme) => {
    button.replaceChildren(icon(theme === 'volcano' ? 'sun' : 'moon'));
    button.setAttribute('aria-pressed', String(theme === 'volcano'));
  };
  button.addEventListener('click', () => {
    const theme = themeNow() === 'volcano' ? 'snow' : 'volcano';
    settings.theme = theme;
    save();
    draw(theme);
    setTheme(theme);
  });
  draw(themeNow());
  return button;
}

function buildControls() {
  document.getElementById('siteSettings')?.replaceChildren(languageButton(), darkColorsButton());
  buildCurrencyChoice();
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
  document.body.append(button);
}

if (typeof document !== 'undefined') {
  Object.assign(settings, mergeSettings(
    guessSettings(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone), readSaved()));
  const { theme } = readSaved() ?? {};
  if (THEMES.includes(theme)) settings.theme = theme;
  colorBrowser();
  buildControls();
  buildContact();
  buildToTop();
  showVersion();
  wireSheets();
  apply();
  buildSectionMenu();
}
