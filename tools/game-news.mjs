// Reads which monsters and skills the official news announce for a season, to see whether the database has them.
// Every season gets a page named seasonNNannounce, with a card for each new monster and skill and the day it starts.
// Nothing here touches the network or the disk.

export const NEWS_URL = 'https://monsterhunternow.com/en/news';
const DAY = 86_400_000;
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const plain = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const text = (s) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|’/g, "'").trim();

/** The season announcements an index page links to, newest season first. */
export const announcements = (html) => [...new Set([...html.matchAll(/href="\/en\/news\/(season\d+announce)"/g)].map((m) => m[1]))].sort((a, b) => parseInt(b.slice(6), 10) - parseInt(a.slice(6), 10));

/** {monsters, skills, from: time the season starts}. Throws when the page no longer looks as expected. */
export function readAnnouncement(html) {
  const cards = (name) => [...new Set([...html.matchAll(new RegExp(`class="_${name}_[^"]*"[^>]*>([^<]+)<`, 'g'))].map((m) => text(m[1])))];
  const monsters = cards('monsterName'), skills = cards('skillName');
  const date = /Update Date (?:&amp;|&|and) Time<\/h\d>[\s\S]{0,600}?<p>\w+, (\w+) (\d+)\w\w, (\d{4})/.exec(html);
  const month = MONTHS.indexOf(date?.[1]);
  if (!monsters.length) throw new Error('the announcement has no monster cards');
  if (month < 0) throw new Error('the announcement does not say when the season starts');
  return { monsters, skills, from: Date.UTC(+date[3], month, +date[2]) };
}

/** Announced names the database still lacks, once the season has been running for a few days. */
export function missingFrom(db, news, now, patience = 3) {
  if (now < news.from + patience * DAY) return [];
  const has = (list, name) => list.some((x) => plain(x.name) === plain(name));
  return [...news.monsters.filter((n) => !has(db.monsters, n)), ...news.skills.filter((n) => !has(db.skills, n))];
}
