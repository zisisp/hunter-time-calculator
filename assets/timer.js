/* The health timer: drag the level, tap plus and minus, or type the numbers. */
import { settings } from './site.js';

const READY_SHARE = 0.3;
const MINUTES_TO_FULL = 60;
const MAX_HP_KEY = 'mhn-helper:max-hp';

/** Minutes until health reaches a share (0 to 1) of the maximum. */
export function minutesTo(share, total, current) {
  return Math.max(0, MINUTES_TO_FULL * (share - current / total));
}

const $ = (id) => document.getElementById(id);
const say = (english, japanese) => (settings.lang === 'ja' ? japanese : english);
const currentInput = $('currentValue');
const totalInput = $('totalValue');
const slider = $('healthSlider');
const vessel = $('vessel');

function formatMinutes(minutes) {
  const totalSeconds = Math.round(minutes * 60);
  const mins = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return say(`${mins}m ${seconds}s`, `${mins}分${seconds}秒`);
}

function showError(input, message) {
  $(`${input.id}Error`).textContent = message;
  input.setAttribute('aria-invalid', String(Boolean(message)));
}

function calculate() {
  const total = totalInput.valueAsNumber;
  const entered = currentInput.valueAsNumber;
  const totalOk = total > 0;

  const totalError = Number.isNaN(total) ? say('Enter your max HP.', '最大HPを入力してください。')
    : totalOk ? '' : say('Max HP must be more than 0.', '最大HPは0より大きい数にしてください。');
  const currentError = Number.isNaN(entered) ? say('Enter your current HP.', '現在のHPを入力してください。')
    : entered < 0 ? say("Current HP can't be below 0.", '現在のHPは0以上にしてください。')
      : totalOk && entered > total ? say(`Current HP can't be higher than max HP (${total}).`, `現在のHPは最大HP（${total}）を超えられません。`)
        : '';
  showError(totalInput, totalError);
  showError(currentInput, currentError);

  if (totalError || currentError) {
    $('huntTime').textContent = '–';
    $('huntHp').textContent = '–';
    $('fullTime').textContent = '–';
    $('spoken').textContent = '';
    return;
  }

  const current = entered === 1 ? 0 : entered; // the lowest health the game shows is 1, but recovery starts from 0
  const huntHp = Math.ceil(READY_SHARE * total);
  const ready = current >= READY_SHARE * total;
  const hunt = formatMinutes(minutesTo(READY_SHARE, total, current));
  const full = current >= total ? say('Full', '満タン') : formatMinutes(minutesTo(1, total, current));
  if (!ready) $('huntTime').textContent = hunt; // when ready it fades out with its last time
  $('huntMark').setAttribute('aria-hidden', String(ready));
  $('readyText').setAttribute('aria-hidden', String(!ready));
  $('huntHp').textContent = `${huntHp} HP`;
  $('fullTime').textContent = full;
  $('hpNow').textContent = entered;
  $('hpMax').textContent = total;
  $('spoken').textContent = ready ? say(`Ready to hunt. Full health: ${full}`, `狩りに行けます。全回復：${full}`)
    : say(`Hunt again at ${huntHp} HP, in ${hunt}. Full health in ${full}`, `${huntHp} HPで狩り再開、あと${hunt}、全回復まで${full}`);

  slider.max = total;
  slider.value = entered;
  vessel.classList.toggle('ready', ready);
  place(entered / total);
}

/* The vessel's own units: the level runs from its bottom edge up to the full health line. */
const range = () => $('level').offsetHeight;
const HANDLE = 56;

function place(share) {
  $('level').style.setProperty('--share', Math.max(share, 0.004));
  const top = share * range();
  vessel.classList.toggle('roomy', top > HANDLE + 8 + 56);   // the words fit under the handle
  $('readyText').style.setProperty('--rise', `${top}px`);
  $('handle').style.setProperty('--drop', `${Math.max(10, top - HANDLE - 8)}px`);
}

function used() {
  window.countEventOnce?.('used-calculator', 'Used the calculator'); // missing if an ad blocker stopped visit-counter.js
}

function setCurrent(value) {
  const highest = totalInput.valueAsNumber > 0 ? totalInput.valueAsNumber : Infinity;
  currentInput.value = Math.min(highest, Math.max(1, Math.round(value)));
  used();
  calculate();
}

/* ----- dragging ----- */

const SLOP = 5;   // a finger that moves less than this is a tap
let drag = null;

vessel.addEventListener('pointerdown', (event) => {
  if (drag || event.button !== 0 || !(totalInput.valueAsNumber > 0)) return;
  drag = { id: event.pointerId, y: event.clientY, from: currentInput.valueAsNumber || 0, onHandle: Boolean(event.target.closest('.handle')), moved: false };
});

vessel.addEventListener('pointermove', (event) => {
  if (drag?.id !== event.pointerId) return;
  if (!drag.moved) {
    if (Math.abs(event.clientY - drag.y) < SLOP) return;
    drag.moved = true;
    drag.y = event.clientY;
    vessel.setPointerCapture(event.pointerId);
    vessel.classList.add('dragging');
  }
  setCurrent(drag.from + ((drag.y - event.clientY) / range()) * totalInput.valueAsNumber);
});

function release(event) {
  if (drag?.id !== event.pointerId) return;
  const { moved, onHandle } = drag;
  drag = null;
  vessel.classList.remove('dragging');
  if (moved) {
    // the click that follows a drag must not press the button under the finger
    const swallow = (click) => { click.stopPropagation(); click.preventDefault(); };
    vessel.addEventListener('click', swallow, { capture: true, once: true });
    setTimeout(() => vessel.removeEventListener('click', swallow, { capture: true }), 50);
  } else if (!onHandle && event.type === 'pointerup') {
    setCurrent(((vessel.getBoundingClientRect().bottom - event.clientY) / range()) * totalInput.valueAsNumber);
  }
}
vessel.addEventListener('pointerup', release);
vessel.addEventListener('pointercancel', release);

/* ----- buttons, keys and typing ----- */

slider.addEventListener('input', () => setCurrent(slider.valueAsNumber));
$('hpButton').addEventListener('click', () => $('hpSheet').showModal());

function remember() {
  if (totalInput.valueAsNumber > 0) {
    try { localStorage.setItem(MAX_HP_KEY, totalInput.value); } catch { /* only convenience is lost */ }
  }
}

currentInput.addEventListener('input', () => { used(); calculate(); });
totalInput.addEventListener('input', () => { used(); remember(); calculate(); });
[currentInput, totalInput].forEach((input) => {
  input.addEventListener('focus', () => input.select());
  input.addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); $('hpSheet').close(); } });   // or the same key presses the button that gets the focus back
});

document.querySelectorAll('.step').forEach((button) => button.addEventListener('click', () => {
  const input = $(button.dataset.for);
  const next = (input.valueAsNumber || 0) + Number(button.dataset.step);
  if (input === currentInput) return setCurrent(next);
  input.value = Math.max(1, next);
  used();
  remember();
  calculate();
}));

/* A sheet closed on an impossible number goes back to one that works. */
$('hpSheet').addEventListener('close', () => {
  if (!(totalInput.valueAsNumber > 0)) totalInput.value = $('hpMax').textContent;
  if (!(currentInput.valueAsNumber >= 0)) currentInput.value = $('hpNow').textContent;
  currentInput.value = Math.min(currentInput.valueAsNumber, totalInput.valueAsNumber);
  remember();
  calculate();
});

$('calculatorForm').addEventListener('submit', (event) => event.preventDefault());

/* ----- codes ----- */

document.querySelectorAll('[data-copy]').forEach((button) => button.addEventListener('click', async () => {
  const code = $(button.dataset.copy);
  try {
    await navigator.clipboard.writeText(code.textContent.replace(/\s/g, ''));
    button.classList.add('done');
    setTimeout(() => button.classList.remove('done'), 2000);
  } catch { // copying is blocked: select the code, so that it can be copied by hand
    getSelection().selectAllChildren(code);
  }
}));

/* ----- start ----- */

try {
  const saved = Number(localStorage.getItem(MAX_HP_KEY));
  if (saved > 0) totalInput.value = saved;
} catch { /* no storage: keep the default */ }

document.addEventListener('site-settings', calculate);
addEventListener('resize', calculate);
calculate();
