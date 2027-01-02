import test from 'node:test';
import assert from 'node:assert/strict';
import { startSite } from '../site.mjs';

const FORUM = 'https://github.com/zisisp/mhn-helper-forum';

test('every page links to the bug form of the forum repository, already filled in, and to the forum', async () => {
  const site = await startSite(), person = await site.newVisitor({ settings: {} });
  for (const [name, title] of [['index.html', 'Timer'], ['build.html', 'Best build'], ['value.html', 'Offers']]) {
    const page = await person.visit(name);
    const bug = new URL(await page.getByRole('link', { name: 'Report a bug' }).getAttribute('href'));
    assert.equal(bug.origin + bug.pathname, `${FORUM}/issues/new`);
    assert.deepEqual(Object.fromEntries(bug.searchParams), { template: 'bug.yml', page: title });
    assert.equal(await page.getByRole('link', { name: 'Forum' }).getAttribute('href'), `${FORUM}/discussions`);
    await page.close();
  }
  await person.leave();
});

test('no page leads to the code repository, and the privacy page leads to the forum', async () => {
  const site = await startSite(), person = await site.newVisitor({ settings: {} });
  for (const name of ['index.html', 'build.html', 'value.html', 'moves.html', 'privacy.html']) {
    const page = await person.visit(name), links = await page.locator('a').evaluateAll((all) => all.map((a) => a.href));
    assert.deepEqual(links.filter((href) => href.includes('zisisp/hunter-time-calculator')), [], name);
    if (name === 'privacy.html') assert.ok(links.some((href) => href.startsWith(FORUM)));
    await page.close();
  }
  await person.leave();
});
