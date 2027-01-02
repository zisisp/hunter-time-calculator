import test from 'node:test';
import assert from 'node:assert/strict';
import { gameData, openBuild } from '../site.mjs';

test('a bowgun fires every ammo type it holds, in turn', async () => {
  const { ammo } = gameData().weapons.find((w) => w.type === 'light-gun' && w.set === 'jyur');
  assert.ok(ammo.length > 1);
  const page = await openBuild('light-gun:jyur');
  await page.locator('.how summary').click();
  assert.ok((await page.locator('.play').innerText()).includes(ammo.map((a) => a.name).join(' → ')));
  await page.leave();
});
