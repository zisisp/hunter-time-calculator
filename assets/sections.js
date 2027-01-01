const START_TIME = 500;
const STILL_TIME = 150;
const FOLD_TIME = 260;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

function findSections(page) {
  return [...page.querySelectorAll('h2, details')]
    .filter((part) => !part.parentElement.closest('details, dialog') && part.getClientRects().length)
    .filter((part) => part.localName === 'h2' || !part.closest('section[aria-labelledby]'))
    .map((part) => ({ part, name: part.dataset.menu || (part.querySelector('summary .name') ?? part).textContent.trim() }))
    .filter(({ name }) => name);
}

export function buildSectionMenu() {
  const menu = document.getElementById('sections');
  if (!menu) return;
  const page = menu.parentElement;
  const list = document.createElement('ul');
  menu.append(list);
  let sections = [];
  let current = -1;
  let chosen = -1;
  let travelling = 0;

  const show = (part) => part.scrollIntoView({ block: 'start', behavior: calm() ? 'auto' : 'smooth' });

  function travel(time) {
    clearTimeout(travelling);
    travelling = setTimeout(() => { travelling = 0; follow(); }, time);
  }

  function go(index) {
    const { part } = sections[index];
    const unfolds = part.localName === 'details' && !part.open;
    if (unfolds) part.open = true;
    const focused = part.querySelector('summary') ?? part;
    if (focused === part) part.tabIndex = -1;
    focused.focus({ preventScroll: true });
    chosen = index;
    travel(START_TIME);
    mark(index);
    show(part);
    if (unfolds) setTimeout(() => { if (chosen === index && part.isConnected) show(part); }, FOLD_TIME);
  }

  function mark(index) {
    if (index === current) return;
    current = index;
    [...list.children].forEach(({ firstChild }, i) => {
      if (i === index) firstChild.setAttribute('aria-current', 'true');
      else firstChild.removeAttribute('aria-current');
    });
    const item = list.children[index];
    list.scrollTo({ left: item ? item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2 : 0, behavior: calm() ? 'auto' : 'smooth' });
  }

  function follow() {
    menu.classList.toggle('stuck', scrollY > 0 && menu.getBoundingClientRect().top <= 0);
    if (travelling) return;
    const line = menu.offsetHeight + 24;
    const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
    const top = sections[chosen]?.part.getBoundingClientRect().top;
    if (atEnd && top >= 0 && top < innerHeight) return mark(chosen);
    chosen = -1;
    mark(sections.findLastIndex(({ part }) => part.getBoundingClientRect().top <= line));
  }

  function draw() {
    const names = sections.map(({ name }) => name).join('\n');
    sections = findSections(page);
    if (names !== sections.map(({ name }) => name).join('\n')) {
      current = -1;
      list.replaceChildren(...sections.map(({ name }, index) => {
        const button = Object.assign(document.createElement('button'), { type: 'button', textContent: name });
        button.addEventListener('click', () => go(index));
        const item = document.createElement('li');
        item.append(button);
        return item;
      }));
    }
    document.documentElement.style.scrollPaddingTop = `${menu.offsetHeight + 8}px`;
    follow();
  }

  let waiting = false;
  const redraw = () => {
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => { waiting = false; draw(); });
  };
  new MutationObserver((changes) => { if (changes.some(({ target }) => !menu.contains(target))) redraw(); })
    .observe(page, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-menu'] });
  addEventListener('scroll', () => { if (travelling) travel(STILL_TIME); follow(); }, { passive: true });
  addEventListener('resize', redraw);
  draw();
}
