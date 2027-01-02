export const NEWS_URL = 'https://monsterhunternow.com/en/news';
const DAY = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|’/g, "'").trim();

export const announcements = (html) => [...new Set([...html.matchAll(/href="\/en\/news\/(season\d+announce)"/g)].map((m) => m[1]))].sort((a, b) => parseInt(b.slice(6), 10) - parseInt(a.slice(6), 10));

export function readAnnouncement(html) {
  const cards = (name) => [...new Set([...html.matchAll(new RegExp(`class="_${name}_[^"]*"[^>]*>([^<]+)<`, 'g'))].map((m) => text(m[1])))];
  const monsters = cards('monsterName'), skills = cards('skillName');
  const date = /Update Date (?:&amp;|&|and) Time<\/h\d>[\s\S]{0,600}?<p>\w+, (\w+) (\d+)\w\w, (\d{4})/.exec(html);
  const month = MONTHS.indexOf(date?.[1]);
  if (!monsters.length) throw new Error('the announcement has no monster cards');
  if (month < 0) throw new Error('the announcement does not say when the season starts');
  return { monsters, skills, from: Date.UTC(+date[3], month, +date[2]) };
}

export function missingFrom(db, news, now, patience = 3) {
  if (now < news.from + patience * DAY) return [];
  const has = (list, name) => list.some((x) => plain(x.name) === plain(name));
  return [...news.monsters.filter((n) => !has(db.monsters, n)), ...news.skills.filter((n) => !has(db.skills, n))];
}

const TYPE_KEYS = { 'sword & shield': 'shield-sword', 'light bowgun': 'light-gun', 'heavy bowgun': 'heavy-gun' };
const typeKey = (name) => TYPE_KEYS[name.toLowerCase()] ?? name.toLowerCase().replace(/ /g, '-');
const after = (line) => line.replace(/^[^:]*:\s*/, '');
const skillName = (s) => plain(s.replace(/\(.*?\)/g, ''));

export const posts = (html) => html.split('_horizontalCard_').slice(1).flatMap((card) => {
  const slug = /href="\/en\/news\/([\w-]+)"/.exec(card)?.[1];
  if (!slug) return [];
  const [before, rest = ''] = card.split(/_newsTitleWrap_/), time = (s) => +(/timestamp="(\d+)"/.exec(s)?.[1] ?? 0);
  const published = time(before);
  return [{ slug, title: text(/_newsTitle_[^>]*>([^<]+)</.exec(card)?.[1] ?? slug), published, from: (/_eventDate_/.test(rest) && time(rest.split('_eventDate_')[1])) || published }];
});

export function readEventPost(html) {
  const lines = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, '').split(/<\/?(?:p|li|ul|ol|h\d|div|br|td|tr)\b[^>]*>/).map((x) => text(x).replace(/\s+/g, ' ')).filter(Boolean);
  const weapons = lines.flatMap((line, i) => {
    if (!/^Weapon type:/i.test(line) || /,/.test(line) || !/^■/.test(lines[i - 1] ?? '')) return [];
    const end = lines.findIndex((x, j) => j > i && /^(■|Weapon type)/i.test(x)), rows = lines.slice(i + 1, Math.min(i + 5, end < 0 ? lines.length : end));
    const element = after(rows.find((x) => /^Element:/i.test(x)) ?? 'Element: None').toLowerCase(), skills = rows.find((x) => /^(Equipment )?skills?:/i.test(x));
    return [{ name: lines[i - 1].replace(/^■\s*/, ''), type: typeKey(after(line)), ele: element === 'none' ? null : element,
      skills: skills ? [...after(skills).matchAll(/([^,]+?),? Lv\.? ?(\d+)/g)].map((m) => ({ name: m[1].trim(), lv: +m[2] })) : [] }];
  });
  const styled = lines.some((x) => x.split(/(?<=[.!])\s/).some((s) => /style customiz/i.test(s) && /(exclusive weapons?|this weapon|these weapons|weapons)\b.*\b(support|can|now)\b|now with style customiz/i.test(s)));
  return { weapons, styled };
}

export function missingFromEvent(db, post) {
  const event = new Set(db.sets.filter((s) => s.event).map((s) => s.key));
  return post.weapons.flatMap((w) => {
    const gapsOf = (x) => {
      const lacks = w.skills.filter((k) => !x.skills.some((y) => skillName(db.skills[y.s].name) === skillName(k.name) && Math.max(...y.lv) >= k.lv));
      if (w.skills.length && lacks.length === w.skills.length) return [`${w.name}: the weapon itself`];
      return [...lacks.map((k) => `${w.name}: the skill ${k.name}`), ...(post.styled && (!x.sc || x.sc === 'unknown') ? [`${w.name}: Style Customization`] : [])];
    };
    const found = db.weapons.filter((x) => event.has(x.set) && x.type === w.type && x.ele === w.ele).map(gapsOf);
    return found.sort((x, y) => x.length - y.length || /itself$/.test(x[0]) - /itself$/.test(y[0]))[0] ?? [`${w.name}: the weapon itself`];
  });
}
