/* A text field that narrows down a list while you type (a "combobox").
 *
 *   const box = combobox(input, { items: () => [{ value, text, also, group }], pick: (value) => …, none: () => 'No match' });
 *   box.show('Text of the current choice');   // for a field that keeps its choice; leave it out for one that only adds
 *
 * `also` is another name to search in, `group` a heading, shown only while nothing is typed.
 * The list opens on focus. Arrow keys, Enter and Esc work as in a select.
 */

const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();

/** The items that contain every word typed. Names that start with the text come first; the order is kept otherwise. */
export function narrow(items, typed) {
  const text = plain(typed), words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return items;
  const names = (x) => [x.text, x.also ?? ''].map(plain);
  const found = items.filter((x, i) => names(x).some((n) => words.every((w) => n.includes(w))) && items.findIndex((y) => y.value === x.value) === i);
  const first = (x) => (names(x).some((n) => n.startsWith(text)) ? 0 : 1);
  return found.sort((a, b) => first(a) - first(b));
}

let count = 0;

export function combobox(input, { items, pick, none }) {
  const list = document.createElement('ul'), id = `combo-${++count}`;
  let at = -1, kept = '';
  list.id = id;
  list.className = 'combo-list';
  list.role = 'listbox';
  list.hidden = true;
  list.setAttribute('aria-label', input.labels?.[0]?.textContent ?? '');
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
    at = all.length ? (n + all.length) % all.length : -1;
    all.forEach((x, i) => x.setAttribute('aria-selected', String(i === at)));
    if (at < 0) return input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-activedescendant', all[at].id);
    // only the list scrolls, never the page
    const { offsetTop: top, offsetHeight: high } = all[at];
    if (top < list.scrollTop) list.scrollTop = top - 40; else if (top + high > list.scrollTop + list.clientHeight) list.scrollTop = top + high - list.clientHeight;
  };
  const draw = (typed) => {
    const nodes = [];
    let group;
    narrow(items(), typed).forEach((x, i) => {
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
    mark(plain(typed) ? 0 : -1);
  };
  const open = (typed = '') => { draw(typed); list.hidden = false; input.setAttribute('aria-expanded', 'true'); };
  const close = () => { list.hidden = true; at = -1; input.value = kept; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const choose = (x) => { close(); input.blur(); pick(x.value); }; // blur puts the phone's keyboard away

  list.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') e.preventDefault(); }); // a mouse press must not take the focus away
  input.addEventListener('focus', () => { input.select(); open(); });
  input.addEventListener('click', () => { if (list.hidden) open(); });
  input.addEventListener('input', () => open(input.value));
  input.addEventListener('blur', () => setTimeout(() => { if (document.activeElement !== input && !list.matches(':active')) close(); }, 120));
  document.addEventListener('pointerdown', (e) => { if (!list.hidden && !input.parentElement.contains(e.target)) close(); });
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
      e.preventDefault(); // closes the list and not the sheet around it
      e.stopPropagation();
      close();
    }
  });
  return { show(text) { kept = text; if (list.hidden) input.value = text; } };
}
