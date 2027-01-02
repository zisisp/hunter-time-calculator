import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SITE } from './site.mjs';

export function copyOfRepository(t) {
  const place = fs.mkdtempSync(path.join(os.tmpdir(), 'mhn-e2e-'));
  t.after(() => fs.rmSync(place, { recursive: true, force: true }));
  const work = path.join(place, 'work'), origin = path.join(place, 'origin.git'), bin = path.join(place, 'bin'), output = path.join(place, 'output'), calls = path.join(place, 'calls');
  const identity = { GIT_AUTHOR_NAME: 'e2e', GIT_AUTHOR_EMAIL: 'e2e@example.invalid', GIT_COMMITTER_NAME: 'e2e', GIT_COMMITTER_EMAIL: 'e2e@example.invalid' };
  const env = { ...process.env, ...identity, PATH: `${bin}:${process.env.PATH}`, GITHUB_OUTPUT: output, GITHUB_CALLS: calls, GITHUB_RUN_ID: '1', GITHUB_REPOSITORY: 'e2e/e2e', GIT_CONFIG_GLOBAL: '/dev/null' };
  for (const name of ['HTTPS_PROXY', 'https_proxy', 'NODE_USE_ENV_PROXY', 'GITHUB_ACTIONS', 'NODE_TEST_CONTEXT']) delete env[name];

  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(bin, 'gh'), '#!/usr/bin/env bash\nprintf "%s\\n" "$@" >> "$GITHUB_CALLS"\n', { mode: 0o755 });
  fs.writeFileSync(output, '');
  for (const folder of ['tools', 'data', 'assets', 'docs/research']) fs.cpSync(path.join(SITE, folder), path.join(work, folder), { recursive: true });

  const git = (...args) => execFileSync('git', args, { cwd: work, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const commit = (message) => { git('add', '-A'); git('commit', '--quiet', '-m', message); };
  fs.writeFileSync(path.join(work, '.gitignore'), 'node_modules\n');
  git('init', '--quiet', '-b', 'main');
  commit('Start');
  execFileSync('git', ['init', '--quiet', '--bare', '-b', 'main', origin], { env });
  git('remote', 'add', 'origin', origin);
  git('push', '--quiet', 'origin', 'main');

  return {
    work, git, commit,
    file: (name) => path.join(work, name),
    read: (name) => fs.readFileSync(path.join(work, name), 'utf8'),
    write: (name, text) => { fs.mkdirSync(path.dirname(path.join(work, name)), { recursive: true }); fs.writeFileSync(path.join(work, name), text); },
    run: (command, ...args) => { const { status, stdout, stderr } = spawnSync(command, args, { cwd: work, env, encoding: 'utf8' }); return { status, text: stdout + stderr }; },
    filesPublished: () => { git('fetch', '--quiet', 'origin', 'main'); return git('log', '-1', '--name-only', '--format=', 'origin/main').split('\n').filter(Boolean); },
    checksMarkedAsPassed: () => fs.readFileSync(calls, 'utf8').split('\n').filter((line) => line.startsWith('context=')).map((line) => line.slice('context='.length)),
    wasPushed: () => fs.readFileSync(output, 'utf8').includes('pushed=true'),
  };
}
