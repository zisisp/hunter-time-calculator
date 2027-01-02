import { execFileSync } from 'node:child_process';
import { ROOT } from './site.mjs';

const git = (...args) => execFileSync('git', args, { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });

export function assetsOfRelease(commit = process.env.OLD_RELEASE ?? 'origin/main') {
  const names = git('ls-tree', '-r', '--name-only', commit, 'assets/').toString().split('\n').filter((name) => /\.(js|css|wasm)$/.test(name));
  return Object.fromEntries(names.map((name) => [name, git('show', `${commit}:${name}`)]));
}
