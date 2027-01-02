import test from 'node:test';
import assert from 'node:assert/strict';
import { noSidewaysScroll, startSite } from '../site.mjs';

test('language, currency and colors are one tap away on every page, and every page remembers them', async () => {
  const site = await startSite(), person = await site.newVisitor({ size: { width: 320, height: 640 } });
  let page = await person.visit('index.html');
  for (const name of ['index.html', 'build.html', 'value.html']) {
    await page.goto(`${site.address}/${name}`);
    for (const control of ['.site-bar .language', '.site-bar .currency', '.page-foot .colors']) assert.ok(await page.locator(control).isVisible(), `${control} on ${name}`);
    await noSidewaysScroll(page);
  }
  await page.locator('.currency').click();
  await page.locator('#currencyMenu [value=JPY]').click();
  await page.locator('.colors').click();
  await page.locator('.language').click();
  await page.close();
  page = await person.visit('index.html');
  assert.equal(await page.locator('h1').innerText(), '次の狩りまで');
  assert.equal(await page.locator('.currency b').innerText(), '¥');
  assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'volcano');
  await page.locator('.language').click();
  assert.equal(await page.locator('h1').innerText(), 'Next hunt');
  await person.leave();
});
