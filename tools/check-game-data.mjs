import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { NEWS_URL, announcements, missingFrom, missingFromEvent, posts, readAnnouncement, readEventPost } from './game-news.mjs';

const at = (p) => new URL(`../${p}`, import.meta.url), json = (p) => JSON.parse(fs.readFileSync(at(p), 'utf8'));
const REVIEWED = 'tools/skills-reviewed.json', GAPS = 'tools/known-gaps.json', INDEX_PAGES = 6, POST_PAGES = 4, AT_ONCE = 5, DAY = 86_400_000;

export const fingerprint = (s) => createHash('sha256').update(JSON.stringify([s.max, s.game ?? s.desc])).digest('hex').slice(0, 12);

export function skillsToReview(db, effects, reviewed) {
  const out = [];
  for (const s of db.skills) {
    if (reviewed[s.key] !== fingerprint(s)) out.push(`${s.name} (${s.key in reviewed ? 'its numbers changed' : 'new'})`);
    for (const e of effects.skills[s.key] ?? []) if (e.v.length !== s.max) out.push(`${s.name} (${s.max} levels, ${e.v.length} in effects.json)`);
  }
  for (const key of Object.keys(effects.skills)) if (!db.skills.some((s) => s.key === key)) out.push(`${key} (in effects.json, but no skill has this key any more)`);
  return [...new Set(out)];
}

export function gaps(db) {
  const name = (key) => db.sets.find((s) => s.key === key)?.name ?? key, sets = (test) => [...new Set(db.weapons.filter(test).map((w) => name(w.set)))];
  return [
    ...sets((w) => w.sc === 'unknown').map((n) => `${n}: Style Customization bonuses`),
    ...sets((w) => w.partial).map((n) => `${n}: element values`),
    ...db.monsters.filter((m) => !m.parts.length).map((m) => `${m.name}: hit zones`),
    ...db.monsters.filter((m) => m.roar === null).map((m) => `${m.name}: whether it roars`),
  ];
}

async function page(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'mhn-helper (daily data sync)' }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.text();
}

async function seasonGaps(db, index) {
  for (let n = 1; n <= INDEX_PAGES; n++) {
    for (const name of announcements(index[n - 1] ?? await page(`${NEWS_URL}?page=${n}`))) {
      const news = readAnnouncement(await page(`${NEWS_URL}/${name}`));
      if (news.from > Date.now()) { console.log(`News: ${name} starts on ${new Date(news.from).toISOString().slice(0, 10)}, with ${news.monsters.join(', ')}.`); continue; }
      const missing = missingFrom(db, news, Date.now());
      console.log(`News: ${name} announced ${news.monsters.length} monsters and ${news.skills.length} skills.`);
      return missing.length ? [`announced in ${NEWS_URL}/${name} but not in the database: ${missing.join(', ')}`] : [];
    }
  }
  throw new Error(`no season announcement on the first ${INDEX_PAGES} pages`);
}

async function eventGaps(db, index) {
  const all = [...new Map(index.flatMap(posts).map((p) => [p.slug, p])).values()], out = [];
  if (all.length < index.length * 5) throw new Error(`only ${all.length} posts on ${index.length} pages of news; the layout has changed`);
  let weapons = 0;
  for (let i = 0; i < all.length; i += AT_ONCE) {
    const read = await Promise.all(all.slice(i, i + AT_ONCE).map(async (p) => ({ ...p, ...readEventPost(await page(`${NEWS_URL}/${p.slug}`)) })));
    for (const p of read) {
      weapons += p.weapons.length;
      if (Date.now() >= p.from + DAY) out.push(...missingFromEvent(db, p).map((gap) => ({ gap, slug: p.slug })));
    }
  }
  console.log(`News: read ${all.length} posts, which describe ${weapons} event weapons.`);
  for (const p of all.filter((x) => Date.now() - x.published < 45 * DAY)) console.log(`Post: ${new Date(p.published).toISOString().slice(0, 10)} ${NEWS_URL}/${p.slug} ${p.title}`);
  return out;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { reviewed: { type: 'string', multiple: true, default: [] }, known: { type: 'string', multiple: true, default: [] }, 'no-news': { type: 'boolean' } } });
  const db = json('data/mhn.json'), effects = json('data/effects.json'), reviewed = json(REVIEWED), problems = [];
  for (const name of values.reviewed) {
    const s = db.skills.find((x) => x.name === name);
    if (!s) { console.error(`There is no skill "${name}".`); process.exit(1); }
    reviewed[s.key] = fingerprint(s);
  }
  if (values.reviewed.length) fs.writeFileSync(at(REVIEWED), `${JSON.stringify(reviewed, null, 1)}\n`);
  let fromNews = null;
  if (!values['no-news']) {
    try {
      const index = await Promise.all(Array.from({ length: POST_PAGES }, (_, i) => page(`${NEWS_URL}?page=${i + 1}`)));
      fromNews = await eventGaps(db, index);
      problems.push(...await seasonGaps(db, index));
    } catch (e) { problems.push(`the official news could not be read: ${e.message}`); }
  }
  const open = [...new Set([...gaps(db), ...(fromNews ?? []).map((x) => x.gap)])], old = json(GAPS);
  const known = [...old.filter((g) => !fromNews || open.includes(g)), ...values.known];
  if (values.known.some((g) => !open.includes(g))) { console.error(`Not a gap. The gaps are: ${open.join('; ') || 'none'}`); process.exit(1); }
  if (values.known.length) fs.writeFileSync(at(GAPS), `${JSON.stringify([...new Set(known)], null, 1)}\n`);
  const fresh = open.filter((g) => !known.includes(g)), announced = (fromNews ?? []).filter((x) => fresh.includes(x.gap));
  for (const slug of new Set(announced.map((x) => x.slug))) problems.push(`announced in ${NEWS_URL}/${slug} but not in the database: ${announced.filter((x) => x.slug === slug).map((x) => x.gap).join('; ')}`);
  const silent = fresh.filter((g) => !announced.some((x) => x.gap === g));
  if (silent.length) problems.push(`no source has these yet: ${silent.join('; ')}`);
  const skills = skillsToReview(db, effects, reviewed);
  if (skills.length) problems.push(`compare with data/effects.json: ${skills.join(', ')}`);
  for (const p of problems) console.log(`Check: ${p}`);
  if (problems.length) process.exitCode = 2; else console.log('Nothing needs a look.');
}
