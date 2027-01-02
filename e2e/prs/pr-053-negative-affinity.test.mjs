import test from 'node:test';
import assert from 'node:assert/strict';
import { numberIn, openBuild, readCalculation, savedBuild } from '../site.mjs';

test('critical hits and their skills are shown when affinity is negative only on average', async () => {
  const storage = savedBuild({ grade: 5, sc: 0, want: { 'Critical Boost': 1, 'Latent Power': 4 }, without: ['Critical Ferocity', 'Weakness Exploit', 'Critical Eye'] });
  const page = await openBuild('lance:tigr', { storage }), steps = await readCalculation(page);
  assert.ok(numberIn(steps.Affinity.total) < 0, `affinity is ${steps.Affinity.total}`);
  assert.ok(steps.Damage.rows.some(([name]) => name === 'Critical hits'));
  assert.ok(steps['Extra damage of a critical hit'].rows.some(([name]) => name.startsWith('Critical Boost')));
  await page.leave();
});
