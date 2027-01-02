import test from 'node:test';
import assert from 'node:assert/strict';
import { pretendGoogle } from '../google-account.mjs';
import { startSite } from '../site.mjs';

test("Google's window is opened with the readable address", async () => {
  const google = pretendGoogle(), site = await startSite(), person = await site.newVisitor({ outside: google.outside }), page = await person.visit('index.html');
  await page.getByRole('button', { name: 'Your account' }).click();
  await page.getByRole('button', { name: 'Sign in with Google' }).and(page.locator(':enabled')).waitFor();
  assert.equal(google.configs[0].authDomain, 'monster-hunter-now-helper.web.app');
  await person.leave();
});
