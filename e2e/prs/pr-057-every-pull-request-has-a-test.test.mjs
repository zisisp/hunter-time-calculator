import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { copyOfRepository } from '../repository.mjs';
import { ROOT } from '../site.mjs';

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const tests = fs.readdirSync(new URL('.', import.meta.url)).filter((name) => name.endsWith('.test.mjs'));
const withoutTest = JSON.parse(fs.readFileSync(new URL('../no-test.json', import.meta.url), 'utf8'));
const numberOf = (name) => Number(name.match(/^pr-(\d{3,})-[a-z0-9-]+\.test\.mjs$/)?.[1]);

test('every merged pull request, and the one being checked, has a test or a reason for having none', (t) => {
  assert.deepEqual(tests.filter((name) => !numberOf(name)), [], 'name the file pr-NNN-what-it-does.test.mjs');
  if (git('rev-parse', '--is-shallow-repository').trim() === 'true') return t.skip('run git fetch --unshallow to check the history');
  const subjects = git('log', '--format=%s', 'HEAD').split('\n');
  const merged = subjects.map((s) => s.match(/^Merge pull request #(\d+) /)?.[1] ?? s.match(/\(#(\d+)\)$/)?.[1]).filter(Boolean).map(Number);
  const known = new Set([...tests.map(numberOf), ...Object.keys(withoutTest).map(Number)]);
  const needed = new Set([...merged, Number(process.env.PULL_REQUEST)].filter(Boolean));
  assert.deepEqual([...needed].filter((n) => !known.has(n)), [], 'these pull requests need e2e/prs/pr-NNN-….test.mjs or a line in e2e/no-test.json, see e2e/README.md');
});

test('a replaced pull request has no test of its own, and its replacement is known', () => {
  const tested = new Set(tests.map(numberOf));
  for (const [number, { why, replacedBy }] of Object.entries(withoutTest)) {
    assert.ok(why, `${number} needs a reason`);
    assert.ok(!tested.has(Number(number)), `${number} is in no-test.json and still has a test`);
    if (replacedBy) assert.ok(tested.has(replacedBy) || withoutTest[replacedBy], `${number} is replaced by ${replacedBy}, which has no test`);
  }
});

test('the nightly data can still reach main when both checks are required there', (t) => {
  const copy = copyOfRepository(t);
  copy.write('data/site.json', '{ "version": "1.0", "updated": "2099-01-01" }\n');
  const result = copy.run('bash', 'tools/publish-data.sh', 'Update game data', 'site.json');
  assert.equal(result.status, 0, result.text);
  const jobs = ['no-comments.yml', 'e2e.yml'].map((name) => fs.readFileSync(`${ROOT}/.github/workflows/${name}`, 'utf8').match(/^    name: (.+)$/m)[1]);
  assert.deepEqual(copy.checksMarkedAsPassed(), jobs);
});
