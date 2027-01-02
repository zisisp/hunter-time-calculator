import test from 'node:test';
import assert from 'node:assert/strict';
import { openOffers, PHONE } from '../site.mjs';

test('the button takes the visitor and the keyboard back to the top', async () => {
  const page = await openOffers({ size: PHONE });
  await page.locator('#tables .offer').first().waitFor();
  await page.evaluate(() => scrollTo(0, 2000));
  await page.waitForFunction(() => scrollY > 1500);
  await page.getByRole('button', { name: 'Back to top' }).click();
  await page.waitForFunction(() => scrollY === 0);
  assert.equal(await page.evaluate(() => document.activeElement.localName), 'h1');
  await page.leave();
});
