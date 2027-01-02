import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers, PHONE, startSite } from '../site.mjs';

test('back to top is always there, on every page', async () => {
  const site = await startSite(), person = await site.newVisitor({ size: PHONE, settings: {} });
  for (const name of ['index.html', 'build.html', 'value.html']) {
    const page = await person.visit(name);
    await page.getByRole('button', { name: 'Back to top' }).waitFor();
    await page.close();
  }
  await person.leave();
});

test('the section menu stays at the top, unfolds the section and marks it', async () => {
  const page = await openOffers({ size: PHONE }), menu = page.locator('#sections');
  const choose = async (name) => {
    await menu.getByRole('button', { name, exact: true }).click();
    await menu.locator('button[aria-current=true]', { hasText: name }).waitFor();
  };
  await choose('Gem packs');
  const packs = page.locator('details', { has: page.locator('summary', { hasText: 'Gem packs' }) });
  assert.ok(await packs.evaluate((x) => x.open));
  await page.waitForFunction(() => Math.abs(document.querySelector('#sections').getBoundingClientRect().top) <= 1);
  await packs.locator('summary').waitFor();
  await choose('Limited time');
  await page.leave();
});

test('the build page has the menu too', async () => {
  const site = await startSite(), person = await site.newVisitor({ settings: {} }), page = await person.visit('build.html');
  await page.locator('#sections button', { hasText: 'Weapon ranking' }).click();
  assert.ok(await page.locator('#rankBox').evaluate((x) => x.open));
  await person.leave();
});
