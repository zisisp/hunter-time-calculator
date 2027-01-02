import test from 'node:test';
import assert from 'node:assert/strict';
import { copyOfRepository } from '../repository.mjs';

test('the check refuses a change that adds a comment and allows a bare link to a pull request', (t) => {
  const copy = copyOfRepository(t), check = () => copy.run('node', 'tools/comments/check.mjs', 'HEAD^');
  const mark = '/'.repeat(2);
  copy.write('assets/new.js', `export const a = 1;\n${mark} explains a\n`);
  copy.commit('Add a comment');
  const refused = check();
  assert.equal(refused.status, 1);
  assert.match(refused.text, /assets\/new\.js:2 Comment in the code/);

  copy.write('assets/other.js', `export const b = 1; ${mark} https://github.com/zisisp/hunter-time-calculator/pull/16\n`);
  copy.commit('Link a pull request');
  assert.equal(check().status, 0, check().text);
});
