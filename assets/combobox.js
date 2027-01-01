const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

export function narrow(items, typed) {
  const text = plain(typed), words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  const names = (x) => [x.text, x.also ?? ''].map(plain);
  const found = items.filter((x, i) => names(x).some((n) => words.every((w) => n.includes(w))) && items.findIndex((y) => y.value === x.value) === i);
  const spaced = (n) => ` ${(n.match(/\d+|[^\d\s\p{P}]+/gu) ?? []).join(' ')} `;
  const rank = (n) => (n.startsWith(text) ? 0 : 2) + (spaced(n).includes(spaced(text)) ? 0 : 1);
  const best = (x) => Math.min(...names(x).map(rank));
  return found.sort((a, b) => best(a) - best(b));
}

let count = 0;

export function combobox(input, { items, pick, none }) {
  const list = document.createElement('ul'), id = `combo-${++count}`;
  let at = -1, kept = '';
  list.id = id;
  list.className = 'combo-list';
  list.role = 'listbox';
  list.hidden = true;
  input.after(list);
  input.parentElement.classList.add('combo');
  Object.assign(input, { type: 'text', role: 'combobox', autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
  input.setAttribute('autocapitalize', 'off');
  input.setAttribute('aria-autocomplete', 'list');
  input.setAttribute('aria-controls', id);
  input.setAttribute('aria-expanded', 'false');

  const options = () => [...list.querySelectorAll('[role=option]')];
  const mark = (n) => {
    const all = options();
    at = all.length && n !== null ? (n + all.length) % all.length : -1;
    all.forEach((x, i) => x.setAttribute('aria-selected', String(i === at)));
    if (at < 0) return input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-activedescendant', all[at].id);
    const { offsetTop: top, offsetHeight: high } = all[at];
    if (top < list.scrollTop) list.scrollTop = top - 40; else if (top + high > list.scrollTop + list.clientHeight) list.scrollTop = top + high - list.clientHeight;
  };
  const draw = (typed) => {
    const nodes = [];
    let group;
    const found = narrow(items(), typed);
    found.forEach((x, i) => {
      if (!plain(typed) && x.group !== group) {
        group = x.group;
        nodes.push(Object.assign(document.createElement('li'), { role: 'presentation', className: 'combo-group', textContent: group }));
      }
      const option = Object.assign(document.createElement('li'), { role: 'option', id: `${id}-${i}`, textContent: x.text });
      option.addEventListener('click', () => choose(x));
      nodes.push(option);
    });
    if (!nodes.length) nodes.push(Object.assign(document.createElement('li'), { role: 'presentation', className: 'combo-none', textContent: none() }));
    list.replaceChildren(...nodes);
    list.scrollTop = 0;
    const now = found.findIndex((x) => x.text === kept);
    mark(plain(typed) ? 0 : now < 0 ? null : now);
    if (!plain(typed) && at >= 0) list.scrollTop = options()[at].offsetTop - list.clientHeight / 2 + 22;
  };
  const pressOutside = (e) => { if (!input.parentElement.contains(e.target)) close(); };
  const open = (typed = '') => {
    list.setAttribute('aria-label', input.labels?.[0]?.textContent || input.getAttribute('aria-label') || '');
    const opening = list.hidden;
    list.hidden = false;
    draw(typed);
    if (opening) list.scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-expanded', 'true');
    document.addEventListener('pointerdown', pressOutside);
  };
  const close = () => { document.removeEventListener('pointerdown', pressOutside); list.hidden = true; at = -1; input.value = kept; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const choose = (x) => { close(); input.blur(); pick(x.value); };

  list.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') e.preventDefault(); });
  input.addEventListener('focus', () => { input.select(); open(); });
  input.addEventListener('click', () => { if (input.value === kept) input.select(); if (list.hidden) open(); });
  input.addEventListener('input', () => open(input.value));
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input && !list.matches(':active')) close(); }, 120));
  input.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (list.hidden) open();
      mark(e.key === 'ArrowDown' ? at + 1 : at < 0 ? -1 : at - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!list.hidden && at >= 0) options()[at].click();
    } else if (e.key === 'Escape' && !list.hidden) {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  });
  return { show(text) { kept = text; if (list.hidden) input.value = text; } };
}
