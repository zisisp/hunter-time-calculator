#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), 'prs');
const wanted = process.argv.slice(2).map((word) => (/^\d+$/.test(word) ? `pr-${word.padStart(3, '0')}-` : word));
const files = fs.readdirSync(folder).filter((name) => name.endsWith('.test.mjs') && (!wanted.length || wanted.some((word) => name.includes(word))));
if (!files.length) {
  console.error(`No test for ${process.argv.slice(2).join(', ')}.`);
  process.exit(1);
}
const { status } = spawnSync(process.execPath, ['--test', '--test-reporter=spec', `--test-concurrency=${os.availableParallelism()}`, ...files.map((name) => path.join(folder, name))], { stdio: 'inherit' });
process.exit(status ?? 1);
