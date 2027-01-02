import test from 'node:test';
import assert from 'node:assert/strict';
import { copyOfRepository } from '../repository.mjs';
import { numberIn, openBuild } from '../site.mjs';

const EVENT = 'https://monsterhunternow.com/en/news/winter-event';
const day = (n) => Date.now() + n * 86_400_000;
const card = (slug) => `<li class="_horizontalCard_1"><eve-date-format timestamp="${day(-9)}"></eve-date-format><a href="/en/news/${slug}" class="_newsTitleWrap_1"><div class="_newsTitle_1">News about ${slug}</div></a></li>`;
const SEASON = '<p class="_monsterName_1">Kirin</p><p class="_skillName_1">Focus</p><h2>Update Date & Time</h2><p>Thursday, December 17th, 2026</p>';
const WINTER = `<p>These event-exclusive weapons now support style customization!</p>
  <p>■ Twin Wreathes</p><ul><li>Weapon type: Dual blades</li><li>Element: Paralysis</li><li>Equipment skills: Evade Extender Lv3, Solidarity (New Year) Lv1</li></ul>
  <p>■ Snowball Cannon</p><ul><li>Weapon type: Heavy bowgun</li><li>Element: Ice</li><li>Equipment skills: Focus Lv1</li></ul>`;

function readTheNews(copy) {
  const pages = Object.fromEntries([1, 2, 3, 4].map((n) => [`https://monsterhunternow.com/en/news?page=${n}`, [...(n === 1 ? ['winter-event', 'season12announce'] : []), ...Array.from({ length: 8 }, (_, i) => `post-${n}-${i}`)].map(card).join('')]));
  copy.write('news.mjs', `const pages = ${JSON.stringify({ ...pages, [EVENT]: WINTER, 'https://monsterhunternow.com/en/news/season12announce': SEASON })};
globalThis.fetch = async (url) => new Response(pages[url] ?? '<p>Hunters,</p>');\n`);
  return copy.run('node', '--import', './news.mjs', 'tools/check-game-data.mjs');
}

test('the nightly check names the event weapons and styles that a small news post announces and we lack', (t) => {
  const copy = copyOfRepository(t), db = JSON.parse(copy.read('data/mhn.json'));
  const first = readTheNews(copy);
  assert.equal(first.status, 2, first.text);
  assert.match(first.text, new RegExp(`Check: announced in ${EVENT} but not in the database: Snowball Cannon: the weapon itself\n`));
  assert.match(first.text, new RegExp(`Post: .* ${EVENT} News about winter-event`));
  delete db.weapons.find((w) => w.set === 'winter-25' && w.type === 'dual-blades').sc;
  copy.write('data/mhn.json', JSON.stringify(db));
  assert.match(readTheNews(copy).text, /Twin Wreathes: Style Customization; Snowball Cannon: the weapon itself/);
});

for (const [weapon, type, styles] of [
  ['Twin Wreathes', 'dual-blades', ['No style', 'Feral Demon Mode', 'Spiral Slash']],
  ['Wrapping Bow', 'bow', ['No style', 'Dodgebolt', 'Power Volley']],
]) {
  test(`${weapon} has its styles, and its customization adds damage`, async () => {
    const page = await openBuild(`${type}:winter-25`);
    assert.deepEqual(await page.locator('#answer .switch').first().locator('button').evaluateAll((all) => all.map((b) => b.firstChild.textContent)), styles);
    const customized = numberIn(await page.locator('.build .number').first().innerText());
    await page.leave();
    const plain = await openBuild(`${type}:winter-25`, { storage: { 'mhn-helper:build': JSON.stringify({ sc: 0 }) } });
    assert.ok(numberIn(await plain.locator('.build .number').first().innerText()) < customized);
    await plain.leave();
  });
}
