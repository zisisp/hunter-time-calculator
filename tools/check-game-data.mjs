// Looks for what the nightly update cannot settle by itself. Writes nothing, except with --reviewed.
// Usage: node check-game-data.mjs [--reviewed "<skill name>" ...] [--no-news]
//   1. Damage skills that are new or whose numbers changed since somebody compared them with data/effects.json.
//      --reviewed records that this was done for a skill, after data/effects.json was corrected.
//   2. Monsters and skills that the official news announced and the database still lacks.
// Exit code: 0 all fine, 2 something in the "Check:" lines needs a look.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';
import { NEWS_URL, announcements, missingFrom, readAnnouncement } from './game-news.mjs';

const at = (p) => new URL(`../${p}`, import.meta.url), json = (p) => JSON.parse(fs.readFileSync(at(p), 'utf8'));
const REVIEWED = 'tools/skills-reviewed.json', INDEX_PAGES = 6; // a season lasts about 13 weeks, four or five pages of news

/** Changes when the game's numbers for a skill change. Event skills are not on the official site, so there the text counts. */
export const fingerprint = (s) => createHash('sha256').update(JSON.stringify([s.max, s.game ?? s.desc])).digest('hex').slice(0, 12);
export const concernsDamage = (s, effects) => s.key in effects.skills || /damage|attack power|affinity|element value/i.test(s.desc.join(' '));

/** Names of skills to compare with effects.json, each with the reason. */
export function skillsToReview(db, effects, reviewed) {
  const out = [];
  for (const s of db.skills) {
    if (concernsDamage(s, effects) && reviewed[s.key] !== fingerprint(s)) out.push(`${s.name} (${s.key in reviewed ? 'its numbers changed' : 'new'})`);
    for (const e of effects.skills[s.key] ?? []) if (e.v.length !== s.max) out.push(`${s.name} (${s.max} levels, ${e.v.length} in effects.json)`);
  }
  return [...new Set(out)];
}

async function page(url) {
  const r = await fetch(url, { headers: { 'user-agent': 'mhn-helper (daily data sync)' }, signal: AbortSignal.timeout(60_000) });
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return r.text();
}

async function newsGaps(db) {
  for (let n = 1; n <= INDEX_PAGES; n++) {
    for (const name of announcements(await page(`${NEWS_URL}?page=${n}`))) {
      const news = readAnnouncement(await page(`${NEWS_URL}/${name}`));
      if (news.from > Date.now()) { console.log(`News: ${name} starts on ${new Date(news.from).toISOString().slice(0, 10)}, with ${news.monsters.join(', ')}.`); continue; }
      const missing = missingFrom(db, news, Date.now());
      console.log(`News: ${name} announced ${news.monsters.length} monsters and ${news.skills.length} skills.`);
      return missing.length ? [`announced in ${NEWS_URL}/${name} but not in the database: ${missing.join(', ')}`] : [];
    }
  }
  throw new Error(`no season announcement on the first ${INDEX_PAGES} pages`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values } = parseArgs({ options: { reviewed: { type: 'string', multiple: true, default: [] }, 'no-news': { type: 'boolean' } } });
  const db = json('data/mhn.json'), effects = json('data/effects.json'), reviewed = json(REVIEWED), problems = [];
  for (const name of values.reviewed) {
    const s = db.skills.find((x) => x.name === name);
    if (!s) { console.error(`There is no skill "${name}".`); process.exit(1); }
    reviewed[s.key] = fingerprint(s);
  }
  if (values.reviewed.length) fs.writeFileSync(at(REVIEWED), `${JSON.stringify(reviewed, null, 1)}\n`);
  const skills = skillsToReview(db, effects, reviewed);
  if (skills.length) problems.push(`compare with data/effects.json: ${skills.join(', ')}`);
  if (!values['no-news']) {
    try { problems.push(...await newsGaps(db)); } catch (e) { problems.push(`the official news could not be read: ${e.message}`); }
  }
  for (const p of problems) console.log(`Check: ${p}`);
  if (problems.length) process.exitCode = 2; else console.log('Nothing needs a look.');
}
