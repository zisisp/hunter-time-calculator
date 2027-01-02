import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SITE, readSite } from '../site.mjs';

test('every weapon type has an expert, and the command the experts use knows it', () => {
  const { types } = JSON.parse(readSite('data/mhn.json'));
  const experts = fs.readdirSync(path.join(SITE, '.claude/agents')).filter((f) => f.endsWith('-expert.md')).map((f) => readSite(`.claude/agents/${f}`));
  assert.equal(experts.length, types.length);
  for (const { key, name } of types) {
    assert.ok(experts.some((text) => text.includes(`weapon-facts.mjs ${key}`)), `no expert reads ${key}`);
    const { status, stdout } = spawnSync('node', ['tools/weapon-facts.mjs', key], { cwd: SITE, encoding: 'utf8' });
    assert.equal(status, 0);
    assert.ok(stdout.includes(name) && stdout.length > 500, `too little about ${name}`);
  }
});
