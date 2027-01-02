import test from 'node:test';
import assert from 'node:assert/strict';
import { assetsOfRelease } from '../old-release.mjs';
import { buildsReady, startSite } from '../site.mjs';

test('the pages work while a browser still has the scripts of the release before', async () => {
  const site = await startSite({ files: assetsOfRelease() }), person = await site.newVisitor({ settings: {}, storage: { 'mhn-offer-value:shop': '"app"' } });
  const offers = await person.visit('value.html');
  await offers.locator('#loading').waitFor({ state: 'hidden' });
  assert.ok(await offers.locator('#tables h2').count());
  await offers.locator('#shop label', { hasText: 'Web Store' }).click();
  await offers.locator('.offer .price').first().waitFor();
  await buildsReady(await person.visit('build.html#lance:ratha'));
  const timer = await person.visit('index.html');
  assert.match(await timer.locator('#huntTime').innerText(), /^\d+m/);
  await person.leave();
});
