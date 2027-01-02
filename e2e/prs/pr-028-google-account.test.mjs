import test from 'node:test';
import assert from 'node:assert/strict';
import { pretendGoogle, signIn } from '../google-account.mjs';
import { startSite } from '../site.mjs';

test('choices follow a signed-in visitor to another device, and deleting the account erases them', async () => {
  const google = pretendGoogle(), site = await startSite(), device = () => site.newVisitor({ outside: google.outside });
  const first = await device(), phone = await first.visit('index.html');
  assert.deepEqual(first.requests.filter((url) => url.includes('firebase')), [], 'the sign-in code loads only when it is needed');
  await phone.locator('#hpButton').click();
  await phone.locator('#totalValue').fill('180');
  await phone.keyboard.press('Enter');
  await signIn(phone);
  await phone.locator('.account-message', { hasText: 'Your choices are saved.' }).waitFor();
  assert.equal(google.saved.get('users/hunter/saved/choices').values.maxHp, '180');

  const second = await device(), laptop = await second.visit('index.html');
  assert.equal(await laptop.locator('#hpMax').innerText(), '100');
  await signIn(laptop);
  await laptop.locator('.account-message', { hasText: 'Your saved choices are now on this device.' }).waitFor();
  assert.equal(await laptop.locator('#hpMax').innerText(), '180');

  await laptop.getByRole('button', { name: 'Delete my account' }).click();
  await laptop.getByRole('button', { name: 'Delete', exact: true }).click();
  await laptop.locator('.account-message', { hasText: 'are deleted.' }).waitFor();
  assert.equal(google.saved.size, 0);
  assert.deepEqual(google.deleted, ['hunter']);
  await first.leave();
  await second.leave();
});

test('signing out keeps the choices in the browser, and the privacy page is one tap away', async () => {
  const google = pretendGoogle(), site = await startSite(), person = await site.newVisitor({ outside: google.outside, storage: { 'mhn-helper:max-hp': '150' } });
  const page = await person.visit('index.html');
  await signIn(page);
  await page.locator('.account-message', { hasText: 'Your choices are saved.' }).waitFor();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await page.getByRole('button', { name: 'Sign in with Google' }).waitFor();
  assert.equal(await page.locator('#hpMax').textContent(), '150');
  await page.locator('#accountSheet a:visible', { hasText: 'Privacy' }).click();
  await page.locator('h1', { hasText: 'Privacy' }).waitFor();
  await person.leave();
});
