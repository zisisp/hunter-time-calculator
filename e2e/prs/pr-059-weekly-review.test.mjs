import test from 'node:test';
import assert from 'node:assert/strict';
import { readSite, visitPage } from '../site.mjs';

const reviewer = readSite('.claude/agents/site-reviewer.md');
const review = readSite('.claude/skills/review-site/SKILL.md');
const refinement = readSite('.claude/skills/refine-board/SKILL.md');

test('the weekly reviewer is told about every page a visitor can reach', async () => {
  const found = new Set(['index.html']);
  for (const name of found) {
    const page = await visitPage(name, { settings: {} });
    const links = await page.locator('a[href]').evaluateAll((all) => all.map((a) => new URL(a.href)).filter((u) => u.origin === location.origin).map((u) => u.pathname.slice(1) || 'index.html'));
    for (const link of links) found.add(link);
    await page.leave();
  }
  assert.ok(found.size >= 4, `only ${[...found]} can be reached`);
  assert.deepEqual([...found].filter((name) => !reviewer.includes(`\`${name}\``)), [], 'name these pages in .claude/agents/site-reviewer.md');
});

test('a finding of the weekly review is not proposed to Zed a second time by the daily refinement', () => {
  assert.match(review, /`site-reviewer` agent/);
  assert.match(review, /\*\*Labels\*\*: `proposed`/);
  assert.match(refinement, /weekly review \(`\.claude\/skills\/review-site\/SKILL\.md`\) files its findings as `proposed`/);
  assert.match(refinement, /labelled `new`/);
});
