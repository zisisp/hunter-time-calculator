import test from 'node:test';
import assert from 'node:assert/strict';
import { buildsReady, gameData, openBuild, PHONE, noSidewaysScroll, numberIn, sameSet, setNumber, startSite, visitPage } from '../site.mjs';

const BUILD = 'mhn-helper:build';
const savedChoices = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '{}'), BUILD);
const topOf = (locator) => locator.evaluate((node) => node.getBoundingClientRect().top + scrollY);
const bestDamage = async (page) => numberIn(await page.locator('.build .worth b').first().innerText());

test('a broken or unknown weapon link opens the picker and says so', async () => {
  for (const link of ['#%', '#lance:nope', '#lance:nope?grade=5']) {
    const page = await visitPage(`build.html${link}`, { settings: {} });
    await page.locator('#pick', { hasText: 'No weapon was found for this link' }).waitFor();
    assert.ok(await page.locator('#weaponList button').count());
    await page.leave();
  }
  const page = await openBuild('lance:glav');
  await page.evaluate(() => { location.hash = '#%'; });
  await page.locator('#pick', { hasText: 'No weapon was found for this link' }).waitFor();
  await page.leave();
});

test('capital letters in a weapon link do not matter', async () => {
  const page = await openBuild('LANCE:GLAV');
  assert.equal(await page.locator('#weaponBar h2').innerText(), 'Glavenus Lance');
  await page.leave();
});

test('the moves page leads back to the same weapon and settings', async () => {
  const page = await openBuild('lance:glav?monster=ratha&grade=9');
  await page.locator('summary', { hasText: 'How this is worked out' }).click();
  await page.getByRole('link', { name: 'Moves and motion values of each weapon' }).click();
  await page.locator('#types [data-type="lance"][aria-pressed="true"]').waitFor();
  await page.getByRole('link', { name: 'Back to Best build' }).click();
  await buildsReady(page);
  assert.equal(await page.locator('#weaponBar h2').innerText(), 'Glavenus Lance');
  assert.equal(await page.locator('#monster').inputValue(), 'Rathalos');
  assert.equal(await page.locator('#grade').inputValue(), '9');
  await page.leave();
});

test('the monster you hunt stands next to the weapon, and one tap clears it', async () => {
  const page = await openBuild('lance:glav', { size: PHONE }), any = await bestDamage(page);
  await setNumber(page, '#choices #monster', 'rathalos');
  await page.waitForFunction((before) => !document.querySelector('#answer[hidden]') && document.querySelector('.build .worth b').textContent !== before, await page.locator('.build .worth b').first().innerText());
  assert.ok(await bestDamage(page) < any);
  await page.getByRole('button', { name: 'Clear the monster' }).click();
  await page.waitForFunction((n) => Number(document.querySelector('.build .worth b').textContent.replace(/\D/g, '')) === n, any);
  assert.equal(await page.locator('#monster').inputValue(), 'Any monster');
  await page.leave();
});

test('a shared link shows the same build, and the visitor keeps their own settings', async () => {
  const site = await startSite();
  const sender = await site.newVisitor({ settings: {} }), from = await sender.visit('build.html#lance:glav');
  await buildsReady(from);
  await setNumber(from, '#monster', 'rathalos');
  await setNumber(from, '#grade', '9');
  await setNumber(from, '#wantMore', 'guard');
  await from.locator('#wantList li').first().waitFor();
  await from.locator('#result[aria-busy="false"]').waitFor();
  await from.locator('#answer .switch button', { hasText: 'No style' }).click();
  await from.locator('#result[aria-busy="false"]').waitFor();
  await from.locator('.skip').first().click();
  await from.locator('#result[aria-busy="true"]').waitFor().catch(() => {});
  await from.locator('#result[aria-busy="false"] #answer .left-out').waitFor();
  const shown = [await sameSet(from), await bestDamage(from)];
  await from.getByRole('button', { name: 'Share' }).click();
  await from.locator('#status', { hasText: 'Link copied' }).waitFor();
  const link = (await from.evaluate(() => navigator.clipboard.readText())).replace(/^.*\//, '');

  const own = { grade: 6, level: 2, monster: 'diab' };
  const friend = await site.newVisitor({ settings: {}, storage: { [BUILD]: JSON.stringify(own) } }), to = await friend.visit(link);
  await buildsReady(to);
  await to.locator('#made .visiting').waitFor();
  assert.deepEqual([await sameSet(to), await bestDamage(to)], shown);
  assert.equal(await to.locator('#wantList li').count(), 1);
  const kept = await savedChoices(to);
  assert.deepEqual({ grade: kept.grade, level: kept.level, monster: kept.monster }, own);
  await setNumber(to, '#level', '4');
  await to.waitForFunction(() => location.hash.includes('level=4'));
  assert.equal((await savedChoices(to)).level, 2);
  await to.getByRole('button', { name: 'Use my settings' }).click();
  await to.waitForFunction(() => document.querySelector('#grade').value === '6');
  await buildsReady(to);
  assert.equal(await to.locator('#monster').inputValue(), 'Diablos');
  assert.equal(await to.locator('.visiting').count(), 0);
  await sender.leave();
  await friend.leave();
});

test('the settings of a shared link also hold for another weapon', async () => {
  const page = await openBuild('lance:glav?monster=ratha&grade=9&style=1', { storage: { [BUILD]: JSON.stringify({ grade: 6, level: 2, monster: 'diab' }) } });
  await page.getByRole('button', { name: 'Change' }).click();
  await page.locator('#pick .visiting').waitFor();
  await page.locator('#weaponList button', { hasText: 'Hammer' }).click();
  await buildsReady(page);
  assert.equal(await page.locator('#weaponBar h2').innerText(), 'Glavenus Hammer');
  assert.deepEqual([await page.locator('#grade').inputValue(), await page.locator('#monster').inputValue()], ['9', 'Rathalos']);
  assert.equal((await savedChoices(page)).grade, 6);
  await page.leave();
});

test('nonsense in a shared link falls back to the usual settings', async () => {
  const page = await openBuild('lance:glav?grade=99&level=x&monster=nobody&want=__proto__:3,NOPE:2&exclude=helm:nope&uptime=:&counters=-1');
  assert.equal(await page.locator('#grade').inputValue(), '10');
  assert.equal(await page.locator('#monster').inputValue(), 'Any monster');
  assert.equal(await page.locator('#wantList li').count(), 0);
  await page.leave();
});

test('a warning about the element comes before the builds', async () => {
  const page = await openBuild('lance:glav?monster=ratha'), warning = page.locator('.warning', { hasText: 'Rathalos is not weak to Fire' });
  assert.ok(await topOf(warning) < await topOf(page.locator('.build').first()));
  await page.leave();
});

test('the page says why dragon counts against Kirin and Namielle', async () => {
  for (const [monster, cover] of [['kiri', 'lightning'], ['nami', 'water']]) {
    const page = await openBuild(`lance:s-zino?monster=${monster}`);
    await page.locator('.warning', { hasText: `only while covered in ${cover}` }).waitFor();
    await page.leave();
  }
  const page = await openBuild('lance:s-zino?monster=malz');
  assert.equal(await page.locator('.warning').count(), 0);
  await page.leave();
});

test('on a phone the first build starts higher, with the number of builds below the list', async () => {
  const page = await openBuild('lance:glav', { size: { width: 390, height: 844 } });
  const first = await topOf(page.locator('.build').first());
  assert.ok(first < 560, `the first build starts at ${first} px`);
  assert.ok(await topOf(page.locator('.count')) > await topOf(page.locator('.build').last()));
  await page.leave();
});

test('on a wide screen the builds stand beside the choices', async () => {
  const page = await openBuild('lance:glav', { size: { width: 1440, height: 900 } });
  const [choices, result] = await Promise.all(['#choices', '#result'].map((id) => page.locator(id).boundingBox()));
  assert.ok(result.x > choices.x + choices.width && result.y < choices.y);
  assert.ok(result.width > 600);
  await page.leave();
});

test('armor follows the grade of the weapon until the hunter picks another, and the page says what it assumes', async () => {
  const page = await openBuild('lance:kulu'), basis = (text) => page.locator('#result[aria-busy="false"] .basis', { hasText: text }).waitFor();
  await basis('grade 10 armor');
  await setNumber(page, '#grade', '4');
  await basis('grade 4 armor');
  await page.locator('#choices [data-sheet=optionsSheet]').click();
  await setNumber(page, '#armorGrade', '7');
  await page.locator('#optionsSheet .see').click();
  await basis('grade 7 armor');
  await page.leave();
});

test('an armor grade the hunter picked stays, also when it equals the weapon grade', async () => {
  const page = await openBuild('lance:kulu');
  await page.locator('#choices [data-sheet=optionsSheet]').click();
  await setNumber(page, '#armorGrade', '10');
  await page.locator('#optionsSheet .see').click();
  await page.reload();
  await buildsReady(page);
  await setNumber(page, '#grade', '4');
  await page.locator('#result[aria-busy="false"] .basis', { hasText: 'grade 10 armor' }).waitFor();
  await page.leave();
});

test('settings saved before armor could follow the weapon now follow it', async () => {
  const page = await openBuild('lance:kulu', { storage: { [BUILD]: JSON.stringify({ grade: 10, armorGrade: 10 }) } });
  await setNumber(page, '#grade', '4');
  await page.locator('#result[aria-busy="false"] .basis', { hasText: 'grade 4 armor' }).waitFor();
  await page.leave();
});

test('a weapon is found by its name in the game, in both ways to pick', async () => {
  const name = gameData().weapons.find((w) => w.set === 'glav' && w.type === 'lance').name;
  const page = await openBuild();
  await page.locator('#pick', { hasText: 'Pick the monster the weapon is made from' }).waitFor();
  await page.locator('#monsterFilter').fill(name);
  await page.locator('#weaponList button', { hasText: name }).waitFor();
  assert.equal(await page.locator('#monsterList button').count(), 1);
  await page.getByRole('button', { name: 'By weapon type' }).click();
  await page.locator('#monsterList button', { hasText: 'Lance' }).first().click();
  await page.locator('#monsterFilter').fill(name);
  await page.locator('#weaponList button', { hasText: name }).click();
  await buildsReady(page);
  assert.match(await page.locator('#weaponBar').innerText(), new RegExp(name.replace('+', '\\+')));
  await page.leave();
});

test('weapons that do not exist at the chosen grade say from which grade they do', async () => {
  const page = await openBuild('', { storage: { [BUILD]: JSON.stringify({ grade: 1, level: 1, from: 'amat' }) } });
  const weapon = gameData().weapons.find((w) => w.set === 'amat'), first = Math.floor(weapon.atk.findIndex((n) => n > 0) / 5) + 1;
  for (const text of await page.locator('#weaponList button').allInnerTexts()) assert.ok(text.includes(`From grade ${first}`), text);
  await page.locator('#weaponList button').first().click();
  await page.locator('#status', { hasText: `starts at grade ${first}` }).waitFor();
  await page.getByRole('button', { name: `Use grade ${first}` }).click();
  await buildsReady(page);
  await page.leave();
});

test('on a very narrow phone the two lists stand below each other, and a choice brings the weapons into view', async () => {
  const page = await openBuild('', { size: { width: 320, height: 640 } });
  const [left, right] = await page.locator('.pane').evaluateAll((all) => all.map((x) => x.getBoundingClientRect().left));
  assert.equal(left, right);
  await noSidewaysScroll(page);
  await page.locator('#monsterList button', { hasText: 'Almudron' }).click();
  await page.waitForFunction(() => { const { top } = document.querySelector('#weaponsOf').getBoundingClientRect(); return top > 0 && top < innerHeight / 2; });
  await page.leave();
});

test('on a phone the back to top button stands in the tab bar and covers nothing', async () => {
  for (const where of ['index.html', 'value.html', 'build.html']) {
    const page = await visitPage(where, { size: PHONE, settings: {} });
    const [bar, button, lastTab] = await Promise.all([page.locator('.tabs'), page.getByRole('button', { name: 'Back to top' }), page.locator('.tabs a').last()].map((x) => x.boundingBox()));
    assert.ok(button.y >= bar.y && button.y + button.height <= bar.y + bar.height, `${where}: outside the bar`);
    assert.ok(lastTab.x + lastTab.width <= button.x, `${where}: over a tab`);
    await page.leave();
  }
});

test('event weapons with a known name are found by it', async () => {
  const page = await openBuild();
  await page.locator('#monsterFilter').fill('twin wreathes');
  await page.locator('#weaponList button', { hasText: 'Twin Wreathes' }).waitFor();
  await page.leave();
});
