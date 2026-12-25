/* Language and currency for every page, chosen once at the top and remembered in this browser.
 *
 * A page needs <div id="siteSettings"></div> in its header and
 *   <script type="module" src="assets/site.js"></script>
 * Text: put the Japanese beside the English, <p data-ja="日本語">English</p>. For an aria-label use data-ja-label.
 * Everything else: listen for "site-settings" on document. event.detail is {lang, currency}; <html lang> is set too.
 */

export const LANGUAGES = { en: 'English', ja: '日本語' };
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

const KEY = 'mhn-helper:settings';
export const settings = { lang: 'en', currency: 'USD' };

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || 'null');
  } catch {
    return null;
  }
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

function buildControls() {
  const box = document.getElementById('siteSettings');
  if (!box) return;
  const control = (name, label, labelJa, options) => {
    const select = document.createElement('select');
    select.id = `site-${name}`;
    for (const [value, text] of Object.entries(options)) select.append(new Option(text, value, false, value === settings[name]));
    select.addEventListener('change', () => {
      settings[name] = select.value;
      try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* the choice lasts until the page closes */ }
      apply();
    });
    const caption = document.createElement('label');
    caption.htmlFor = select.id;
    caption.dataset.ja = labelJa;
    caption.textContent = label;
    const field = document.createElement('div');
    field.append(caption, select);
    return field;
  };
  box.replaceChildren(
    control('currency', 'Currency', '通貨', CURRENCIES),
    control('lang', 'Language', '言語', LANGUAGES));
}

if (typeof document !== 'undefined') {
  Object.assign(settings, mergeSettings(
    guessSettings(navigator.language, Intl.DateTimeFormat().resolvedOptions().timeZone), readSaved()));
  buildControls();
  apply();
}
