const SDK = 'https://www.gstatic.com/firebasejs/';
const CLOUD = 'https://cloud.invalid/';
const script = (body) => ({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: `const ask = async (what, body) => (await fetch('${CLOUD}' + what, { method: 'POST', body: JSON.stringify(body ?? null) })).json();\n${body}` });

const MODULES = {
  app: "export const initializeApp = (config) => { ask('config', config); return {}; };",
  auth: `
    const KEY = 'pretend-google-user';
    const user = () => JSON.parse(localStorage.getItem(KEY) || 'null');
    export const getAuth = () => ({ authStateReady: async () => {}, get currentUser() { return user(); } });
    export class GoogleAuthProvider { setCustomParameters() {} }
    export const signInWithPopup = async () => { localStorage.setItem(KEY, JSON.stringify({ uid: 'hunter', email: 'hunter@example.invalid', metadata: { lastSignInTime: new Date().toUTCString() } })); return { user: user() }; };
    export const reauthenticateWithPopup = signInWithPopup;
    export const signOut = async () => localStorage.removeItem(KEY);
    export const deleteUser = async () => { await ask('delete-user'); localStorage.removeItem(KEY); };`,
  'firestore-lite': `
    export const getFirestore = () => ({});
    export const doc = (database, ...path) => path.join('/');
    export const serverTimestamp = () => 'now';
    export const getDoc = async (path) => { const saved = await ask('read', { path }); return { exists: () => saved !== null, data: () => saved ?? undefined }; };
    export const setDoc = (path, value) => ask('write', { path, value });
    export const deleteDoc = (path) => ask('erase', { path });`,
};

export function pretendGoogle() {
  const saved = new Map(), configs = [], deleted = [];
  const answers = {
    config: (config) => { configs.push(config); return null; },
    read: ({ path }) => saved.get(path) ?? null,
    write: ({ path, value }) => { saved.set(path, { ...value, values: { ...saved.get(path)?.values, ...value.values } }); return null; },
    erase: ({ path }) => { saved.delete(path); return null; },
    'delete-user': () => { deleted.push('hunter'); return null; },
  };
  return {
    saved, configs, deleted,
    outside: {
      [SDK]: (request) => script(MODULES[request.url().match(/firebase-([\w-]+)\.js/)[1]]),
      [CLOUD]: (request) => ({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(answers[request.url().slice(CLOUD.length)](JSON.parse(request.postData()))) }),
    },
  };
}

export async function signIn(page) {
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
}
