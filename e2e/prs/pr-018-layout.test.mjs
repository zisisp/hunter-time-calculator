import test from 'node:test';
import assert from 'node:assert/strict';
import { noSidewaysScroll, PHONE, startSite } from '../site.mjs';

const PAGES = ['index.html', 'build.html', 'value.html', 'moves.html', 'privacy.html'];

test('every page has the three tabs, opens in Snow, fits a phone and uses only its own files', async () => {
  const site = await startSite(), person = await site.newVisitor({ size: PHONE });
  for (const name of PAGES) {
    const page = await person.visit(name);
    assert.deepEqual(await page.locator('.tabs a').evaluateAll((all) => all.map((a) => a.getAttribute('href'))), ['index.html', 'build.html', 'value.html']);
    if (PAGES.indexOf(name) < 3) assert.equal(await page.locator('.tabs [aria-current=page]').getAttribute('href'), name);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'snow');
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => [...document.fonts].some((f) => f.family.includes('Saira') && f.status === 'loaded')));
    await noSidewaysScroll(page);
    await page.close();
  }
  assert.deepEqual(person.requests.filter((url) => !/goatcounter\.com|gc\.zgo\.at/.test(url)), []);
  await person.leave();
});

test('the health bar can be dragged, tapped and typed in', async () => {
  const site = await startSite(), person = await site.newVisitor({ size: PHONE, settings: {} }), page = await person.visit('index.html');
  const box = await page.locator('#vessel').boundingBox(), full = await page.locator('#level').evaluate((x) => x.offsetHeight), hp = async () => Number(await page.locator('#hpNow').innerText());
  await page.mouse.click(box.x + 20, box.y + box.height - full / 2);
  assert.ok(Math.abs(await hp() - 50) <= 3, 'a tap in the middle is half the health');
  const handle = await page.locator('#hpButton').boundingBox(), x = handle.x + handle.width / 2, y = handle.y + handle.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + full / 4, { steps: 50 });
  await page.mouse.up();
  assert.ok(Math.abs(await hp() - 25) <= 4, 'a drag down by a quarter takes a quarter away');
  await page.locator('#hpButton').click();
  await page.locator('#currentValue').fill('42');
  await page.keyboard.press('Enter');
  assert.equal(await hp(), 42);
  await page.locator('#hpSheet').waitFor({ state: 'hidden' });
  await person.leave();
});
