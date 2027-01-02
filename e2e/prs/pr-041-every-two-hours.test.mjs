import test from 'node:test';
import assert from 'node:assert/strict';
import { readSite } from '../site.mjs';
import { copyOfRepository } from '../repository.mjs';
import { savedStorePage } from '../store-page.mjs';

test('the store is read every two hours, and a run without a change publishes nothing', (t) => {
  const [minute, hours, ...days] = readSite('.github/workflows/update-offers.yml').match(/cron: '([^']+)'/)[1].split(' ');
  assert.match(minute, /^\d+$/);
  assert.equal(hours, '*/2');
  assert.deepEqual(days, ['*', '*', '*']);

  const copy = copyOfRepository(t);
  copy.write('store.html', savedStorePage({ potions: 20, price: 14.99 }));
  const read = () => copy.run('node', 'tools/update-offers.mjs', '--from', 'store.html', '--as-of', '2027-01-02', '--accept-large-changes');
  read();
  copy.run('bash', 'tools/publish-offers.sh');
  const before = copy.git('rev-parse', 'origin/main');
  copy.write('store.html', savedStorePage({ potions: 20, price: 14.99 }));
  assert.match(read().text, /No changes\./);
  assert.match(copy.run('bash', 'tools/publish-offers.sh').text, /Already up to date\./);
  copy.git('fetch', '--quiet', 'origin', 'main');
  assert.equal(copy.git('rev-parse', 'origin/main'), before);
});
