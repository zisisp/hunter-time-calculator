import test from 'node:test';
import assert from 'node:assert/strict';
import { startSite } from '../site.mjs';
import { visitCounter, sentTo } from '../visit-counter.mjs';

test('a new visitor is counted once, and using the calculator once per visit', async () => {
  const site = await startSite(), person = await site.newVisitor({ settings: {}, outside: visitCounter('1,234') });
  const page = await person.visit('index.html');
  await page.locator('#visitorCount', { hasText: '1,234' }).waitFor();
  const more = page.locator('#handle [data-step="1"]');
  await more.click();
  await more.click();
  await page.waitForFunction(() => window.sent?.some((x) => x.path === 'used-calculator'));
  assert.deepEqual((await sentTo(page)).sort(), ['new-visitor', 'used-calculator']);

  const again = await person.visit('index.html');
  await again.waitForFunction(() => window.sent);
  assert.deepEqual(await sentTo(again), []);
  await person.leave();
});

test('without a number the page shows none and keeps working', async () => {
  const site = await startSite(), person = await site.newVisitor({ settings: {} });
  const page = await person.visit('index.html');
  await page.locator('#handle [data-step="1"]').click();
  assert.equal(await page.locator('#hpNow').innerText(), '2');
  assert.equal(await page.locator('#visitorCount').isVisible(), false);
  await person.leave();
});
