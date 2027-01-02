import test from 'node:test';
import assert from 'node:assert/strict';
import { visitPage } from '../site.mjs';

test('the QR picture is beside the codes', async () => {
  const page = await visitPage('index.html', { settings: {} });
  await page.locator('[data-sheet=codesSheet]').click();
  const picture = page.locator('#codesSheet img');
  await picture.scrollIntoViewIfNeeded();
  await page.waitForFunction(() => document.querySelector('#codesSheet img').naturalWidth > 100);
  assert.ok((await picture.boundingBox()).width > 100);
  await page.leave();
});
