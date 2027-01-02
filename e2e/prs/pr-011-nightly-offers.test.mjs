import test from 'node:test';
import assert from 'node:assert/strict';
import { copyOfRepository } from '../repository.mjs';
import { savedStorePage } from '../store-page.mjs';

test('the nightly run puts only the offer files on main, whatever else the branch holds', (t) => {
  const copy = copyOfRepository(t);
  copy.git('checkout', '--quiet', '-b', 'repair');
  copy.write('tools/half-finished.mjs', 'export {};\n');
  copy.commit('Repair the script');
  copy.write('store.html', savedStorePage({ potions: 20, price: 14.99 }));
  const read = copy.run('node', 'tools/update-offers.mjs', '--from', 'store.html', '--as-of', '2027-01-02', '--accept-large-changes');
  assert.match(read.text, /Updated/);
  const published = copy.run('bash', 'tools/publish-offers.sh');
  assert.equal(published.status, 0, published.text);
  assert.ok(copy.wasPushed());
  assert.deepEqual(copy.filesPublished().sort(), ['data/offers.json', 'data/offers.previous.json']);
  assert.ok(copy.git('show', 'origin/main:data/offers.json').includes('web.pack0'));
});
