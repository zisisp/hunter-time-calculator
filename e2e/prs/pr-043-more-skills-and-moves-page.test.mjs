import test from 'node:test';
import assert from 'node:assert/strict';
import { gameData, numberIn, openBuild, readCalculation, savedBuild, visitPage } from '../site.mjs';

test('a skill that works only on certain moves counts there', async () => {
  const page = await openBuild('lance:ratha', { storage: savedBuild({ events: true, want: { 'Heavy Shield': 1 } }) });
  await page.locator('#answer .switch button', { hasText: 'Shield Tackle' }).click();
  await page.locator('#answer .switch [aria-pressed=true]', { hasText: 'Shield Tackle' }).waitFor();
  const { Attack: attack } = await readCalculation(page), row = attack.rows.find(([name]) => name === 'Heavy Shield 1');
  assert.ok(numberIn(row.at(-1)) > 0);
  await page.leave();
});

test('the build page says where such skills count, and leads to the moves of every weapon type', async () => {
  const page = await openBuild('lance:ratha');
  await page.locator('summary', { hasText: 'How this is worked out' }).click();
  const partly = await page.locator('#partly').innerText();
  for (const name of ['Heavy Shield', 'Final Shot', 'Morph Attack Boost', 'Blast Exploit']) assert.ok(partly.includes(name), name);
  await page.getByRole('link', { name: 'Moves and motion values of each weapon' }).click();
  await page.locator('#list h2', { hasText: 'Lance' }).waitFor();
  await page.leave();
});

test('the moves page lists the moves of each weapon type, and each total is the sum of its hits', async () => {
  const page = await visitPage('moves.html', { settings: {} });
  for (const { key, name } of gameData().types) {
    await page.locator(`[data-type="${key}"]`).click();
    assert.equal(await page.locator('#list h2').innerText(), name);
    const rows = await page.locator('#list > table tbody tr').evaluateAll((all) => all.map((tr) => [tr.children[1].textContent, Number(tr.children[2].textContent)]));
    assert.ok(rows.length >= 5, `${name} has ${rows.length} moves`);
    for (const [hits, total] of rows) {
      const sum = hits.split(' + ').reduce((n, hit) => n + hit.split(' × ').map(Number).reduce((a, b) => a * b, 1), 0);
      assert.ok(Math.abs(sum - total) < 0.11, `${name}: ${hits} is not ${total}`);
    }
  }
  await page.leave();
});
