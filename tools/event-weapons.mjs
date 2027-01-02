const LEVELS = 20;

export const bonusTable = ({ each, choice }) => Object.fromEntries(Array.from({ length: LEVELS }, (_, i) => i + 1)
  .map((l) => [l, l === 5 ? ['styles'] : l % 5 ? each[l % 5 - 1] : choice]));

export function addEventWeapons(db, extras) {
  const notes = [];
  for (const x of extras) {
    const own = `${x.set}-${x.type}`, w = db.weapons.find((y) => y.set === x.set && y.type === x.type);
    if (!w) throw new Error(`data/event-weapons.json names ${own}, which is not in the database`);
    w.name ??= x.name;
    const skills = (x.skills ?? []).map((k) => {
      const s = db.skills.findIndex((y) => y.name === k.name);
      if (s < 0) throw new Error(`data/event-weapons.json names the skill ${k.name}, which is not in the database`);
      return { s, at: [k.at], lv: [k.lv] };
    });
    for (const k of skills) if (!w.skills.some((y) => y.s === k.s)) w.skills.push(k);
    if (w.sc && w.sc !== own) notes.push(`mhn.quest now has the Style Customization of ${x.name}, so its numbers are used. Compare them and remove the ones in data/event-weapons.json.`);
    else { w.sc = own; db.sc[own] = bonusTable(x); }
  }
  return notes;
}
