import test from 'node:test';
import assert from 'node:assert/strict';
import { addedComments, findComments, isCode } from './find.mjs';

const texts = (path, source) => findComments(path, source).map((c) => c.text);
const LINK = 'https://github.com/zisisp/hunter-time-calculator/pull/16';

test('finds comments in every kind of file', () => {
  assert.deepEqual(texts('a.js', 'let a = 1; // one\n/* two */'), ['// one', '/* two */']);
  assert.deepEqual(texts('a.css', 'a { color: red; } /* one */'), ['/* one */']);
  assert.deepEqual(texts('a.rs', "fn a<'a>(x: &'a str) {} /// one\n/* two */"), ['/// one', '/* two */']);
  assert.deepEqual(texts('a.html', '<!-- one --><style>/* two */</style><script>// three\n</script>'), ['<!-- one -->', '/* two */', '// three']);
  assert.deepEqual(texts('a.sh', '#!/bin/sh\n# one\necho a # two'), ['# one', '# two']);
  assert.deepEqual(texts('a.yml', 'on: push # one\nrun: |\n  # two\n  echo\nname: x'), ['# one', '# two']);
  assert.deepEqual(texts('a.toml', 'a = "x" # one'), ['# one']);
});

test('does not take other text for a comment', () => {
  assert.deepEqual(texts('a.js', '#!/usr/bin/env node\nconst a = "// no", b = /\\/\\*/, c = `/* ${a} */`;'), []);
  assert.deepEqual(texts('a.css', 'a { background: url(http://x.y/*.png); content: "/* no */"; }'), []);
  assert.deepEqual(texts('a.rs', 'let a = "http://x"; let b = \'"\'; let c = r#"// "no" "#;'), []);
  assert.deepEqual(texts('a.html', '<a href="https://x.y">#1</a><script type="application/ld+json">{"a": "//"}</script>'), []);
  assert.deepEqual(texts('a.sh', 'echo "${a#*: } # no" $# \'# no\'\ncat <<EOF\n# no\nEOF'), []);
  assert.deepEqual(texts('a.yml', "name: Don't\ncolor: '# no'\nvalue: |\n  # no\nurl: a#b"), []);
});

test('allows only a bare link to a pull request or an action run, and lines for tools', () => {
  assert.deepEqual(texts('a.js', `a(); // ${LINK}\n/* https://github.com/a/b/actions/runs/12 */`), []);
  assert.deepEqual(texts('a.sh', `# ${LINK}\n# shellcheck disable=SC2086\necho $a`), []);
  for (const bad of [`// see ${LINK}`, `// ${LINK} fixes it`, '// https://github.com/a/b/issues/3', '// https://example.com/pull/1']) {
    assert.deepEqual(texts('a.js', bad), [bad]);
  }
});

test('gives the line of a comment inside a page', () => {
  assert.equal(findComments('a.html', '<p>\n<script>\nlet a;\n// one\n</script>')[0].line, 4);
});

test('counts only comments that were not there before', () => {
  const old = [{ text: '// a' }], now = [{ text: '// a' }, { text: '// a' }, { text: '// b' }];
  assert.deepEqual(addedComments(old, now), [now[1], now[2]]);
});

test('leaves out documents, data and third-party code, and refuses code it cannot read', () => {
  for (const path of ['README.md', 'data/mhn.json', '.claude/skills/impeccable/scripts/live-browser.js']) assert.equal(isCode(path), false);
  assert.equal(isCode('tools/a.py'), true);
  assert.throws(() => findComments('tools/a.py', ''), /cannot read/);
});
