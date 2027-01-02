import test from 'node:test';
import assert from 'node:assert/strict';
import { openBuild, visitPage } from '../site.mjs';

test('the gunlance has combos for both styles, with one cannon for each Erupting Cannon', async () => {
  const page = await visitPage('moves.html#gunlance', { settings: {} });
  await page.locator('details summary').click();
  const combos = (await page.locator('#list details tbody tr td:first-child').allInnerTexts()).map((text) => text.split('\n'));
  for (const style of ['Blast Dash', 'Guard Reload']) assert.ok(combos.some(([, about]) => about.startsWith(style)), `no combo for ${style}`);
  for (const [name] of combos) assert.ok((name.match(/Erupting Cannon/g) ?? []).length <= (name.match(/Fire Thrust/g) ?? []).length, `${name} fires a cannon too many`);
  await page.leave();
});

test('the buff of Ground Splitter makes Blast Dash stronger than no style', async () => {
  const page = await openBuild('gunlance:zino');
  const damage = Object.fromEntries(await page.locator('#answer .switch').first().locator('button').evaluateAll((all) => all.map((b) => [b.firstChild.textContent, Number(b.querySelector('small').textContent.replace(/\D/g, ''))])));
  assert.ok(damage['Blast Dash'] > damage['No style']);
  await page.leave();
});
