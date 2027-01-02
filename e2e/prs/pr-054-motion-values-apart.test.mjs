import test from 'node:test';
import assert from 'node:assert/strict';
import { openBuild, readCalculation, visitPage } from '../site.mjs';

test('the calculation shows the published motion values of the special and the weakest part apart', async () => {
  const moves = await visitPage('moves.html#lance', { settings: {} });
  await moves.locator('#list h2').waitFor();
  const published = Object.fromEntries(await moves.locator('#list > table tbody tr').evaluateAll((all) => all.map((tr) => [tr.children[0].innerText.replace(/\s+/g, ' ').trim(), Number(tr.children[2].textContent)])));
  await moves.leave();

  const page = await openBuild('lance:ratha'), { 'Motion values': hits } = await readCalculation(page);
  const [, times, listed, part] = hits.rows.find(([name]) => name === 'Special')[1].match(/^([\d.]+) × ([\d.]+) × ([\d.]+)$/);
  assert.equal(Number(listed), published['Dash Attack (SP)'] + published['Advancing Jump Thrust part 2']);
  assert.equal(Number(part), 1.4);
  assert.ok(Number(times) > 0);
  await page.leave();
});
