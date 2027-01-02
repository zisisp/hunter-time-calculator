import test from 'node:test';
import assert from 'node:assert/strict';
import { visitPage } from '../site.mjs';

test('the friend and referral codes can be copied from the timer page', async () => {
  const page = await visitPage('index.html', { settings: {} });
  await page.locator('[data-sheet=codesSheet]').click();
  for (const [row, code] of [['friendCodeText', '452735776570'], ['referralCodeText', '8YM6CJN8']]) {
    await page.locator(`[data-copy=${row}]`).click();
    await page.locator(`[data-copy=${row}].done`).waitFor();
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), code);
  }
  await page.leave();
});
