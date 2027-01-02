import test from 'node:test';
import assert from 'node:assert/strict';
import { visitPage, PHONE } from '../site.mjs';

test('the time until the next hunt is on the screen as soon as the page opens, without scrolling', async () => {
  const page = await visitPage('index.html', { settings: {}, size: PHONE });
  for (const id of ['huntTime', 'fullTime']) {
    const time = page.locator(`#${id}`);
    assert.match(await time.innerText(), /^\d+m \d\ds$/);
    const box = await time.boundingBox();
    assert.ok(box.y >= 0 && box.y + box.height <= PHONE.height, `${id} is off the screen`);
  }
  await page.leave();
});
