export const CHOICES = {
  settings: 'mhn-helper:settings',
  maxHp: 'mhn-helper:max-hp',
  build: 'mhn-helper:build',
  itemValues: 'mhn-offer-value:item-values',
  quest: 'mhn-offer-value:quest',
  shop: 'mhn-offer-value:shop',
  primePass: 'mhn-offer-value:prime-pass',
};

export function remember(key, text) {
  let changed;
  try {
    changed = localStorage.getItem(key) !== text;
    localStorage.setItem(key, text);
  } catch { return; }
  document.dispatchEvent(new CustomEvent('choice-saved', { detail: { key, changed } }));
}
