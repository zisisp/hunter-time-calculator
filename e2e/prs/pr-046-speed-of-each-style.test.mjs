import test from 'node:test';
import assert from 'node:assert/strict';
import { openBuild } from '../site.mjs';

test('ranged weapons and the hunting horn show both styles, each with its own damage', async () => {
  for (const weapon of ['bow:ratha', 'light-gun:ratha', 'hunting-horn:ratha']) {
    const page = await openBuild(weapon), damage = await page.locator('#answer .switch').first().locator('button small').allInnerTexts();
    assert.equal(damage.length, 3, weapon);
    assert.equal(new Set(damage).size, 3, `${weapon}: two styles are equally fast`);
    await page.locator('#answer .note', { hasText: 'count only through how fast hunters kill with them' }).waitFor();
    await page.leave();
  }
});
