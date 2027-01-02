import test from 'node:test';
import assert from 'node:assert/strict';
import { startSite } from '../site.mjs';
import { visitCounter, sentTo } from '../visit-counter.mjs';

test('every page is counted under its own address, and a person only once', async () => {
  const site = await startSite(), person = await site.newVisitor({ settings: {}, outside: visitCounter('1') });
  const counted = [];
  for (const name of ['value.html', 'build.html', 'index.html', 'moves.html']) {
    const page = await person.visit(name);
    await page.waitForFunction(() => window.sent);
    assert.equal(await page.evaluate(() => window.goatcounter.path), `/${new URL(site.address).host}/${name}`);
    counted.push(...await sentTo(page));
    await page.close();
  }
  assert.deepEqual(counted, ['new-visitor']);
  await person.leave();
});
