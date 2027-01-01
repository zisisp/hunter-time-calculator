#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { addedComments, findComments, isCode } from './find.mjs';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const base = process.argv[2] ?? git('merge-base', 'origin/main', 'HEAD').trim();

const changed = (filter) => git('diff', '--no-renames', '--name-only', '-z', `--diff-filter=${filter}`, base, 'HEAD').split('\0').filter(isCode);
const read = (commit, path) => findComments(path, git('show', `${commit}:${path}`)).map((c) => ({ ...c, path }));
const readOld = (path) => { try { return read(base, path); } catch { return []; } };

const problems = [], after = [];
for (const path of changed('AMT')) {
  try { after.push(...read('HEAD', path)); } catch (error) { problems.push({ path, line: 1, message: error.message }); }
}
for (const c of addedComments(changed('DMT').flatMap(readOld), after)) {
  problems.push({ path: c.path, line: c.line, message: `Comment in the code: ${c.text.split('\n')[0].slice(0, 120)}` });
}

const escape = (text) => text.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
for (const p of problems) {
  console.log(`${p.path}:${p.line} ${p.message}`);
  if (process.env.GITHUB_ACTIONS) console.log(`::error file=${p.path},line=${p.line}::${escape(p.message)}`);
}
if (problems.length) {
  console.log('\nCode has no comments here. Only a bare link to the pull request or action run that solves the problem is allowed. See CLAUDE.md.');
  process.exit(1);
}
console.log('No new comments in the code.');
