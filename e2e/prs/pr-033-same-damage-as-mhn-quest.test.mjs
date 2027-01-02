import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { openBuild, SITE } from '../site.mjs';

test('the fixed builds still do the damage that mhn.quest showed', () => {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const { status, stdout } = spawnSync('node', ['--test', 'tools/controls.test.mjs'], { cwd: SITE, env, encoding: 'utf8' });
  assert.equal(status, 0, stdout);
});

test('the Kinsect moves belong to the styles of the insect glaive', async () => {
  const page = await openBuild('insect-glaive:zino'), styles = page.locator('#answer .switch').first().locator('button');
  assert.deepEqual(await styles.evaluateAll((all) => all.map((b) => b.firstChild.textContent)), ['No style', 'Kinsect Slash', 'Awakened Kinsect Attack']);
  await page.leave();
});
