# Accounts

Signing in is optional. Without an account the site works as before and contacts no Firebase server. Zed chose Firebase on 2027-01-01.

## How it works

- `assets/storage.js` lists every choice the site remembers. Pages save through `remember`, which writes to `localStorage` and announces the change. A new choice needs its name in that list and in `firestore.rules`.
- `assets/account.js` draws the account button and sheet, and loads the Firebase SDK from Google's CDN only when the sheet opens or the visitor is already signed in.
- `assets/account-sync.js` decides what goes where. A choice changed on this device since the last sync wins; otherwise the account wins. A choice never synced here wins only if the visitor made it by hand, which the browser notes as `edited`. So defaults written by a page opened for the first time never replace what the account has.
- When the account has something newer, the page reloads once to use it. If the visitor has already touched the page, the new choices wait for the next page.
- A change that could not be sent stays marked as unsent, and goes out the next time a page opens.

## What is stored

| Where | What |
|---|---|
| Firebase Authentication | Name, email address, profile picture link, sign-in dates |
| Firestore, `users/{uid}/saved/choices` | `values`: the choices as text, one entry per name in `assets/storage.js`; `updatedAt` |
| The browser, `mhn-helper:account` | User id, email address, the choices at the last sync, the names of choices edited since |

"Delete my account" removes the document first and then the sign-in. Another device that was signed in notices at its next page and signs out, without writing the document again. `privacy.html` tells visitors all this; change it whenever the table above changes.

A future inventory goes in its own document, `users/{uid}/saved/inventory`, with its own rule, and `deleteAccount` must then remove that one too.

## Setting up the project

Done on 2027-01-01: project `mhn-helper-23fef` in Zed's Google account, free Spark plan, database in `eur3` (Europe), rules published from this repository. The steps, for when it has to be repeated:

1. Open https://console.firebase.google.com and create a project. Google Analytics is not needed.
2. Authentication, Sign-in method: enable Google.
3. Authentication, Settings, Authorized domains: add `hunter-time-calculator.vercel.app` and `zisisp.github.io`.
4. Firestore Database: create a database in production mode, in a European location. The location cannot be changed later.
5. Firestore Database, Rules: paste `firestore.rules` and publish. Repeat this each time that file changes.
6. Project settings, Your apps: add a web app and put its `firebaseConfig` in `assets/account-config.js`. Those values are public by design; the rules are what protects the data.
7. Hosting, Add another site: `monster-hunter-now-helper`. Nothing is deployed there; it only serves Firebase's own sign-in pages under `/__/auth/`.
8. Authentication, Settings, Authorized domains: add `monster-hunter-now-helper.web.app`.
9. Google Cloud console, Google Auth Platform, Clients, the web client: add the redirect URI `https://monster-hunter-now-helper.web.app/__/auth/handler`, and keep the old one.
10. Set `authDomain` in `assets/account-config.js` to `monster-hunter-now-helper.web.app`.

Google's sign-in window shows the `authDomain`, not the site's name, until Google has verified the brand. Steps 7 to 10 replace the project's numbered address there. Showing the name and a logo needs brand verification, with a home page on a domain that Zed owns. Do steps 7 to 9 before step 10, or sign-in fails with `redirect_uri_mismatch`.

The free Spark plan covers 50,000 users a month, and 50,000 reads and 20,000 writes a day. A signed-in visitor costs one read per page opened. It sends only 5 sign-in emails a day, so signing in by email link needs the paid plan.

## Testing

`node --test tools/account.test.mjs` covers the merge. For the rest, run the Firebase emulators with a demo project, and put this in `assets/account-config.js` without committing it:

```js
export const firebaseConfig = {
  apiKey: 'demo', projectId: 'demo-mhn', authDomain: 'localhost:5000',
  emulators: { auth: 'http://127.0.0.1:9099', firestore: ['127.0.0.1', 8080] },
};
```
