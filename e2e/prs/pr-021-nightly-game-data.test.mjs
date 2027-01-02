import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { copyOfRepository } from '../repository.mjs';
import { gameData, openBuild } from '../site.mjs';

test('the nightly run publishes the game data and nothing else', (t) => {
  const copy = copyOfRepository(t), db = JSON.parse(copy.read('data/mhn.json'));
  copy.git('checkout', '--quiet', '-b', 'repair');
  copy.write('tools/half-finished.mjs', 'export {};\n');
  copy.commit('Repair the script');
  copy.write('data/mhn.json', JSON.stringify({ ...db, updated: '2099-01-01' }));
  const published = copy.run('bash', 'tools/publish-data.sh', 'Update game data', 'mhn.json', 'names-ja.json');
  assert.equal(published.status, 0, published.text);
  assert.deepEqual(copy.filesPublished(), ['data/mhn.json']);
});

test('when the sources cannot be read, the data stays as it was', (t) => {
  const copy = copyOfRepository(t), before = copy.read('data/mhn.json');
  copy.write('offline.mjs', "globalThis.fetch = async () => { throw new Error('offline'); };\n");
  const result = copy.run('node', '--import', './offline.mjs', 'tools/update-db.mjs');
  assert.notEqual(result.status, 0);
  assert.match(result.text, /offline/);
  assert.equal(copy.read('data/mhn.json'), before);
  assert.ok(!fs.existsSync(copy.file('data/mhn.json.tmp')));
});

test('every monster with a weapon can be picked', async () => {
  const { weapons, sets } = gameData(), armed = sets.filter((s) => weapons.some((w) => w.set === s.key));
  const page = await openBuild();
  assert.deepEqual((await page.locator('#monsterList button').evaluateAll((all) => all.map((b) => b.dataset.left))).sort(), armed.map((s) => s.key).sort());
  await page.leave();
});
