import { settings, icon, node, bilingual, roundButton, translatePage } from './site.js';
import { CHOICES } from './storage.js';
import { mergeChoices, hasUnsaved, isEmpty } from './account-sync.js';
import { firebaseConfig } from './account-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
const ACCOUNT_KEY = 'mhn-helper:account';
const SAVE_DELAY_MS = 1000;
const RECENT_SIGN_IN_MS = 4 * 60 * 1000;
const NAMES = Object.keys(CHOICES);

const MESSAGES = {
  loading: ['One moment…', 'お待ちください…'],
  saving: ['Saving…', '保存中…'],
  saved: ['Your choices are saved.', '設定は保存されています。'],
  unsaved: ['Not saved yet. It will try again when you open a page.', 'まだ保存されていません。次にページを開いたときに再試行します。'],
  blocked: ['Your browser blocked the Google window. Allow pop-ups for this site, then try again.', 'Googleのウィンドウがブロックされました。ポップアップを許可して、もう一度お試しください。'],
  failed: ['That did not work. Check your connection and try again. Inside another app, open this page in your browser first.', 'うまくいきませんでした。接続を確認して、もう一度お試しください。アプリ内で開いている場合は、ブラウザで開いてください。'],
  otherAccount: ['Choose the same Google account to delete it.', '削除するには、同じGoogleアカウントを選んでください。'],
  deleted: ['Your account and everything saved in it are deleted.', 'アカウントと保存データをすべて削除しました。'],
};

function readAccount() {
  try { return JSON.parse(localStorage.getItem(ACCOUNT_KEY) || 'null'); } catch { return null; }
}
const writeAccount = (account) => localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
const forgetAccount = () => localStorage.removeItem(ACCOUNT_KEY);

function readDevice() {
  const found = NAMES.map((name) => [name, localStorage.getItem(CHOICES[name])]);
  return Object.fromEntries(found.filter(([, text]) => text !== null));
}

let connection;
function connect() {
  connection ??= Promise.all(['app', 'auth', 'firestore-lite'].map((part) => import(`${SDK}/firebase-${part}.js`)))
    .then(async ([app, auth, store]) => {
      const { emulators, ...config } = firebaseConfig;
      const started = app.initializeApp(config);
      const session = auth.getAuth(started), database = store.getFirestore(started);
      if (emulators) {
        auth.connectAuthEmulator(session, emulators.auth, { disableWarnings: true });
        store.connectFirestoreEmulator(database, ...emulators.firestore);
      }
      await session.authStateReady();
      return { auth, store, session, choicesOf: (uid) => store.doc(database, 'users', uid, 'saved', 'choices') };
    })
    .catch((error) => { connection = undefined; throw error; });
  return connection;
}

let touched = false;
for (const kind of ['pointerdown', 'keydown']) addEventListener(kind, () => { touched = true; }, { capture: true, once: true });

async function exchange(mayReload) {
  const { auth, store, session, choicesOf } = await connect();
  const user = session.currentUser, account = readAccount();
  if (!user || !account || user.uid !== account.uid) {
    forgetAccount();
    return null;
  }
  const saved = await store.getDoc(choicesOf(user.uid));
  if (!saved.exists() && account.lastSynced) {
    await auth.signOut(session);
    forgetAccount();
    return null;
  }
  const { merged, toDevice, toCloud } = mergeChoices(NAMES, readDevice(), saved.data()?.values ?? {}, account.lastSynced);
  if (!isEmpty(toCloud) || !saved.exists()) {
    await store.setDoc(choicesOf(user.uid), { values: toCloud, updatedAt: store.serverTimestamp() }, { merge: true });
  }
  if (!readAccount()) return null;
  if (isEmpty(toDevice)) writeAccount({ ...account, lastSynced: merged });
  else if (mayReload()) {
    for (const [name, text] of Object.entries(toDevice)) localStorage.setItem(CHOICES[name], text);
    writeAccount({ ...account, lastSynced: merged });
    location.reload();
  } else {
    const waiting = Object.keys(toDevice).map((name) => [name, account.lastSynced?.[name]]);
    writeAccount({ ...account, lastSynced: { ...merged, ...Object.fromEntries(waiting) } });
  }
  return 'saved';
}

let queue = Promise.resolve();
function sync(mayReload = () => false) {
  queue = queue.then(async () => {
    if (!readAccount()) return;
    show('saving');
    try { show(await exchange(mayReload)); } catch { show('unsaved'); }
  });
  return queue;
}

let saveTimer;
function saveSoon() {
  if (!readAccount()) return;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => { if (hasUnsaved(readDevice(), readAccount()?.lastSynced)) sync(); }, SAVE_DELAY_MS);
}

const google = (auth) => {
  const provider = new auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
};

const CANCELLED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];
const problem = ({ code }) => {
  if (CANCELLED.includes(code)) return null;
  return { 'auth/popup-blocked': 'blocked', 'auth/user-mismatch': 'otherAccount' }[code] ?? 'failed';
};

async function signIn() {
  show('loading');
  try {
    const { auth, session } = await connect();
    const { user } = await auth.signInWithPopup(session, google(auth));
    writeAccount({ uid: user.uid, email: user.email });
    await sync(() => true);
  } catch (error) { show(problem(error)); }
}

async function signOut() {
  show('saving');
  try {
    if (hasUnsaved(readDevice(), readAccount()?.lastSynced)) await sync();
    const { auth, session } = await connect();
    await auth.signOut(session);
    forgetAccount();
    show(null);
  } catch (error) { show(problem(error)); }
}

async function deleteAccount() {
  show('loading');
  try {
    const { auth, store, session, choicesOf } = await connect();
    const user = session.currentUser;
    if (!user) {
      forgetAccount();
      show(null);
      return;
    }
    if (Date.now() - Date.parse(user.metadata.lastSignInTime) > RECENT_SIGN_IN_MS) {
      await auth.reauthenticateWithPopup(user, google(auth));
    }
    clearTimeout(saveTimer);
    await queue;
    await store.deleteDoc(choicesOf(user.uid));
    await auth.deleteUser(user);
    forgetAccount();
    show('deleted');
  } catch (error) { show(problem(error)); }
}

const parts = {};
let message = null;

function show(next) {
  message = next;
  draw();
}

function draw() {
  const account = readAccount();
  parts.opener.replaceChildren(icon(account ? 'user-on' : 'user'));
  parts.guest.hidden = Boolean(account);
  parts.member.hidden = !account;
  parts.email.textContent = account?.email ?? '';
  const busy = ['loading', 'saving'].includes(message);
  for (const button of parts.sheet.querySelectorAll('.account button')) button.disabled = busy;
  parts.message.textContent = message ? MESSAGES[message][settings.lang === 'ja' ? 1 : 0] : '';
}

function askToDelete(asking) {
  parts.confirm.hidden = !asking;
  parts.actions.hidden = asking;
}

const action = (image, text, ja, onclick, className = 'row') =>
  node('button', { type: 'button', className, onclick }, icon(image), bilingual('span', text, ja, { className: 'name' }));

function build() {
  parts.opener = roundButton('Your account', 'アカウント', 'user');
  parts.opener.dataset.sheet = 'accountSheet';
  const close = roundButton('Close', '閉じる', 'close');
  close.dataset.close = '';
  const privacy = () => bilingual('a', 'Privacy', 'プライバシー', { href: 'privacy.html' });

  parts.guest = node('div', { className: 'account' },
    bilingual('p', 'Your choices on this site, on every phone and computer you use.', 'このサイトでの設定を、どの端末でも使えます。'),
    node('button', { type: 'button', className: 'google', onclick: signIn },
      node('img', { src: new URL('icons/google.svg', import.meta.url).href, alt: '', width: 20, height: 20 }),
      bilingual('span', 'Sign in with Google', 'Googleでログイン')),
    node('p', { className: 'quiet' }, privacy()));

  parts.email = node('b', {});
  parts.actions = node('div', {},
    action('sign-out', 'Sign out', 'ログアウト', signOut),
    action('trash', 'Delete my account', 'アカウントを削除', () => askToDelete(true)));
  parts.confirm = node('div', { className: 'confirm', hidden: true },
    bilingual('p', 'Delete your account and everything saved in it? Your choices stay in this browser.', 'アカウントと保存データをすべて削除しますか？このブラウザの設定は残ります。'),
    bilingual('button', 'Delete', '削除', { type: 'button', className: 'button danger', onclick: () => { askToDelete(false); deleteAccount(); } }),
    bilingual('button', 'Keep it', 'やめる', { type: 'button', className: 'button', onclick: () => askToDelete(false) }));
  parts.member = node('div', { className: 'account' }, node('p', {}, parts.email), parts.actions, parts.confirm,
    node('p', { className: 'quiet' }, privacy()));

  parts.message = node('p', { className: 'account-message' });
  parts.message.setAttribute('role', 'status');
  parts.sheet = node('dialog', { className: 'sheet', id: 'accountSheet' },
    node('div', { className: 'sheet-head' }, bilingual('h2', 'Your account', 'アカウント', { id: 'accountTitle' }), close),
    parts.message, parts.guest, parts.member);
  parts.sheet.setAttribute('aria-labelledby', 'accountTitle');

  document.getElementById('siteSettings').prepend(parts.opener);
  document.body.append(parts.sheet);
  parts.opener.addEventListener('click', () => {
    askToDelete(false);
    connect().catch(() => show('failed'));
  });
  translatePage();
  draw();
}

if (firebaseConfig) {
  build();
  document.addEventListener('site-settings', draw);
  document.addEventListener('choice-saved', saveSoon);
  if (readAccount()) sync(() => !touched);
}
