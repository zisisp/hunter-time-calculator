import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SITE, readSite, visitPage } from '../site.mjs';

const clock = (minutes) => `${Math.floor(Math.round(minutes * 60) / 60)}m ${String(Math.round(minutes * 60) % 60).padStart(2, '0')}s`;

test('the times follow 60 minutes from empty to full, with the hunt at 30%', async () => {
  const page = await visitPage('index.html', { settings: {} });
  await page.locator('#hpButton').click();
  for (const [hp, max] of [[1, 100], [20, 100], [29, 100], [10, 125], [37, 125], [1, 250]]) {
    await page.locator('#totalValue').fill(String(max));
    await page.locator('#currentValue').fill(String(hp));
    const from = hp === 1 ? 0 : hp;
    assert.equal(await page.locator('#huntTime').innerText(), clock(60 * (0.3 - from / max)), `hunt with ${hp} of ${max}`);
    assert.equal(await page.locator('#fullTime').innerText(), clock(60 * (1 - from / max)), `full with ${hp} of ${max}`);
  }
  await page.locator('#currentValue').fill('75');
  assert.equal(await page.locator('#huntMark').getAttribute('aria-hidden'), 'true');
  assert.equal(await page.locator('#readyText').getAttribute('aria-hidden'), 'false');
  await page.leave();
});

test('wrong input shows a message, and the max HP is remembered', async () => {
  const page = await visitPage('index.html', { settings: {} });
  await page.locator('#hpButton').click();
  await page.locator('#totalValue').fill('');
  await page.locator('#totalValueError', { hasText: 'Enter your max HP.' }).waitFor();
  await page.locator('#totalValue').fill('150');
  await page.locator('#currentValue').fill('200');
  await page.locator('#currentValueError', { hasText: "can't be higher than max HP (150)" }).waitFor();
  assert.equal(await page.locator('#huntTime').textContent(), '–');
  await page.reload();
  assert.equal(await page.locator('#hpMax').innerText(), '150');
  await page.leave();
});

test('the orchestrator knows every other agent', () => {
  const agents = fs.readdirSync(path.join(SITE, '.claude/agents')).map((f) => path.basename(f, '.md')), text = readSite('.claude/agents/orchestrator.md');
  for (const agent of agents.filter((a) => a !== 'orchestrator')) assert.ok(text.includes(agent), `${agent} is missing`);
  assert.ok(agents.includes('ux-marketing-reviewer'));
});
