//! Finds a very good set, almost always the best one, without proving it.
//!
//! Simulated annealing: change one thing at a time (a piece, a driftstone, the
//! rotation, the bonuses, the stance), always keep a gain and sometimes keep a small
//! loss, less often as the run goes on. The losses are what gets it past skills that
//! only pay off together, such as an advanced skill that needs its base at level 5.
//! Only the sums that change are updated, so a step takes about 0.14 microseconds.
//!
//! Many short runs find more than one long run, and they give a stopping rule: when
//! independent runs from nothing keep ending at the same best set, there is probably
//! nothing better. That is evidence, not proof.

use crate::model::*;

/// The size of the losses that are still kept now and then, at the start and the end of a run.
const HOT: f64 = 0.02;
const COLD: f64 = 0.002;
/// What a missing level of a skill the hunter asked for costs: a factor on the damage. It is small
/// at the start of a run, so that the search can move the skill to another piece, and grows during it.
/// `HARD` holds everywhere else: a set without a missing level always beats one with.
const EASY: f64 = 0.96;
const STRICT: f64 = 0.4;
const HARD: f64 = 1e-3;
/// How many good sets to improve further. More of them keep more kinds of sets alive.
const ELITE: usize = 3;
/// Scores closer than this are the same; the difference is rounding.
const SAME: f64 = 1.0 - 1e-11;

/// A complete set with everything needed to score a small change quickly.
#[derive(Clone, Copy)]
pub struct State {
    pub score: f64,
    pub stance: usize,
    pub value: usize,
    pub rotation: usize,
    pub piece: [u8; 5],
    stones: [u8; MAX_SLOTS],
    filled: usize,
    pub missing: i32, // levels of the skills asked for
    lack: f64,        // what each of them costs now
    levels: Levels,
    sums: Sums,
    fight: Fight,
    stale: bool, // the fight no longer fits the sums
    // what the sums were before the latest changes, to take them back
    old: [f64; LOG],
    was: [u8; LOG],
    logged: usize,
}

impl State {
    pub fn stones(&self) -> &[u8] {
        &self.stones[..self.filled]
    }
}

/// Small fixed generator: the same problem always gives the same answer.
struct Random(u64);
impl Random {
    #[inline]
    fn below(&mut self, n: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        ((self.0 >> 32) * n as u64 >> 32) as usize
    }
}

/// What is worth wearing in one stance.
#[derive(Default)]
struct Arena {
    parts: [Vec<u8>; 5],
    stones: Vec<u8>,
}

impl Arena {
    /// Leaves out every piece that another one of the part can replace without loss, its free
    /// slots standing in for missing levels. The page has done the same for the weapon type;
    /// knowing the stance, the rotations and the weapon's own skills rules out many more.
    fn new(c: &Ctx, w: &Weapon, stance: usize) -> Arena {
        let sums = w.useful_sums(stance);
        let n = c.skills.len();
        let mut own = [0; MAX_SKILLS];
        w.own.iter().for_each(|&(s, l)| own[s as usize] += l);
        // levels that can still count, and skills of which more is not always better
        let mut room = [0u8; MAX_SKILLS];
        let mut mixed = 0u128;
        for s in 0..n {
            let rows = || c.effect(stance, s).rows().filter(|(sum, _)| sums >> sum & 1 == 1);
            if rows().any(|(_, v)| v.iter().any(|&x| x != 0.0)) {
                room[s] = c.skills[s].max.saturating_sub(own[s]);
            }
            room[s] = room[s].max(c.skills[s].want.saturating_sub(own[s]));
            if rows().any(|(sum, v)| TWO_SIDED >> sum & 1 == 1 || (1..6).any(|l| v[l] < v[l - 1])) {
                mixed |= 1 << s;
            }
        }
        let parts = std::array::from_fn(|p| {
            let barred = |i: usize| c.play[stance] == 0 && c.parts[p][i].skills.iter().any(|k| k.0 as i32 == c.reckless);
            let trim = |&(s, l): &(u8, u8)| (s, l.min(room[s as usize]));
            let all: Vec<(usize, Vec<(u8, u8)>)> =
                c.parts[p].iter().map(|q| (q.slots, q.skills.iter().map(trim).filter(|k| k.1 > 0).collect())).collect();
            let level = |i: usize, s: u8| all[i].1.iter().find(|k| k.0 == s).map_or(0, |k| k.1);
            let beats = |a: usize, b: usize| {
                let mut slots = all[b].0;
                for &(s, l) in &all[b].1 {
                    let missing = l.saturating_sub(level(a, s)) as usize;
                    if missing > 0 && !c.skills[s as usize].stone {
                        return false;
                    }
                    slots += missing;
                }
                let same = |&(s, _): &(u8, u8)| mixed >> s & 1 == 0 || level(a, s) == level(b, s);
                all[a].0 >= slots && all[a].1.iter().chain(&all[b].1).all(same)
            };
            let open: Vec<usize> = (0..all.len()).filter(|&i| !barred(i)).collect();
            let beaten = |b: usize| open.iter().any(|&a| a != b && beats(a, b) && (a < b || !beats(b, a)));
            open.iter().filter(|&&b| !beaten(b)).map(|&b| b as u8).collect()
        });
        Arena { parts, stones: c.stones.iter().copied().filter(|&s| room[s as usize] > 0).collect() }
    }
}

struct Search<'a> {
    c: &'a Ctx,
    w: &'a Weapon,
    stances: Vec<usize>,
    arenas: Vec<Arena>, // per stance
    luck: [f64; 256],   // -ln of evenly spread numbers: how large a loss to accept, before heat
}

impl<'a> Search<'a> {
    fn new(c: &'a Ctx, w: &'a Weapon) -> Self {
        let stances = c.best_stances(w);
        let arenas: Vec<Arena> = (0..c.play.len()).map(|t| if stances.contains(&t) { Arena::new(c, w, t) } else { Arena::default() }).collect();
        let stances = stances.into_iter().filter(|&t| arenas[t].parts.iter().all(|p| !p.is_empty())).collect();
        Search { c, w, stances, arenas, luck: std::array::from_fn(|i| -((i as f64 + 0.5) / 256.0).ln()) }
    }

    fn playable(&self, rotation: usize, stance: usize) -> bool {
        self.w.rotations[rotation].stances >> stance & 1 == 1
    }

    fn slots(&self, piece: &[u8; 5]) -> usize {
        (0..5).map(|p| self.c.parts[p][piece[p] as usize].slots).sum()
    }

    fn state(&self, stance: usize, piece: [u8; 5], stones: &[u8]) -> State {
        let mut s = State {
            score: 0.0,
            stance,
            value: 0,
            rotation: (0..self.w.rotations.len()).find(|&r| self.playable(r, stance)).unwrap_or(0),
            piece,
            stones: [0; MAX_SLOTS],
            filled: stones.len(),
            missing: 0,
            lack: HARD,
            levels: [0; MAX_SKILLS],
            sums: [0.0; ROOM],
            fight: Fight::default(),
            stale: true,
            old: [0.0; LOG],
            was: [0; LOG],
            logged: 0,
        };
        s.stones[..stones.len()].copy_from_slice(stones);
        self.w.own.iter().for_each(|&(k, l)| s.levels[k as usize] += l);
        (0..5).for_each(|p| self.c.parts[p][piece[p] as usize].skills.iter().for_each(|&(k, l)| s.levels[k as usize] += l));
        stones.iter().for_each(|&k| s.levels[k as usize] += 1);
        self.refresh(&mut s);
        s
    }

    /// Works everything out again from the levels, without the rounding left by many small changes.
    fn refresh(&self, s: &mut State) {
        s.sums = self.c.sums(s.stance, &s.levels);
        s.stale = true;
        self.rescore(s);
    }

    #[inline]
    fn rescore(&self, s: &mut State) {
        if s.stale {
            s.fight = self.w.fight(self.c, s.rotation, &s.sums);
            s.stale = false;
        }
        s.score = if self.c.allowed(s.stance, &s.levels) { self.w.damage(self.c, s.value, &s.fight, &s.sums) } else { 0.0 };
        if !self.c.wanted.is_empty() {
            s.missing = self.c.missing(&s.levels);
            s.score *= s.lack.powi(s.missing);
        }
    }

    #[inline]
    fn shift(&self, s: &mut State, skill: usize, from: usize, to: usize) {
        if from != to {
            let e = self.c.effect(s.stance, skill);
            for &k in &e.sum {
                s.old[s.logged & (LOG - 1)] = s.sums[k as usize & (ROOM - 1)];
                s.was[s.logged & (LOG - 1)] = k;
                s.logged += 1;
            }
            e.apply(&mut s.sums, from, to);
            s.stale |= e.fight;
        }
    }

    /// Takes back every change of the sums since `logged` was 0.
    #[inline]
    fn undo(&self, s: &mut State) {
        while s.logged > 0 {
            s.logged -= 1;
            s.sums[s.was[s.logged & (LOG - 1)] as usize & (ROOM - 1)] = s.old[s.logged & (LOG - 1)];
        }
    }

    /// Changes the level of a skill, and switches the skill that waits for its level 5.
    #[inline]
    fn add(&self, s: &mut State, skill: u8, by: i32) {
        let k = skill as usize;
        let (level, before) = (s.levels[k], self.c.active(&s.levels, k));
        s.levels[k] = (level as i32 + by) as u8;
        self.shift(s, k, before, self.c.active(&s.levels, k));
        if (level < 5) != (s.levels[k] < 5) {
            for &g in &self.c.skills[k].gates {
                let on = s.levels[g as usize].min(self.c.skills[g as usize].max) as usize;
                if level < 5 { self.shift(s, g as usize, 0, on) } else { self.shift(s, g as usize, on, 0) }
            }
        }
    }

    #[inline]
    fn dress(&self, s: &mut State, part: usize, to: usize) {
        let from = s.piece[part] as usize;
        self.c.parts[part][from].skills.iter().for_each(|&(k, l)| self.add(s, k, -(l as i32)));
        self.c.parts[part][to].skills.iter().for_each(|&(k, l)| self.add(s, k, l as i32));
        s.piece[part] = to as u8;
    }

    #[inline]
    fn push(&self, s: &mut State, k: u8) {
        s.stones[s.filled] = k;
        s.filled += 1;
        self.add(s, k, 1);
    }

    #[inline]
    fn pull(&self, s: &mut State, at: usize) {
        let k = s.stones[at];
        s.filled -= 1;
        s.stones[at] = s.stones[s.filled];
        self.add(s, k, -1);
    }

    /// Adds or takes out random stones until they fit the slots.
    #[inline]
    fn fit(&self, s: &mut State, slots: usize, r: &mut Random) {
        let stones = &self.arenas[s.stance].stones;
        while s.filled > slots {
            let at = r.below(s.filled);
            self.pull(s, at);
        }
        while s.filled < slots && !stones.is_empty() {
            self.push(s, stones[r.below(stones.len())]);
        }
    }

    /// `armor`: whether the pieces may change, or only everything else.
    fn anneal(&self, start: State, r: &mut Random, steps: usize, armor: bool) -> State {
        let c = self.c;
        let mut a = &self.arenas[start.stance];
        let mut s = start;
        let slots = self.slots(&s.piece);
        s.lack = EASY;
        self.fit(&mut s, slots, r);
        self.rescore(&mut s);
        let mut best = start;
        let cool = (COLD / HOT).powf(256.0 / steps as f64);
        let mut heat = HOT;
        for step in 0..steps {
            if step % 256 == 0 {
                heat *= cool;
                s.lack = EASY + (STRICT - EASY) * step as f64 / steps as f64;
                self.refresh(&mut s);
            }
            // the change is made in place and taken back if the score falls below the floor
            let (score, fight, missing) = (s.score, s.fight, s.missing);
            let floor = score * (1.0 - heat * self.luck[r.below(256)]);
            match if armor { r.below(64) } else { [0, 1, 2, 36][r.below(16).min(3)] } {
                0 => {
                    let (old, sums) = (s.stance, s.sums);
                    let t = self.stances[r.below(self.stances.len())];
                    if t == old || !self.playable(s.rotation, t) {
                        continue;
                    }
                    s.stance = t;
                    self.refresh(&mut s);
                    if s.score > floor {
                        a = &self.arenas[t];
                    } else {
                        (s.stance, s.sums) = (old, sums);
                    }
                }
                1 => {
                    let old = s.value;
                    s.value = r.below(self.w.values.len());
                    self.rescore(&mut s);
                    if s.score <= floor {
                        s.value = old;
                    }
                }
                2..=3 => {
                    let old = s.rotation;
                    let new = r.below(self.w.rotations.len());
                    if new == old || !self.playable(new, s.stance) {
                        continue;
                    }
                    s.rotation = new;
                    s.stale = true;
                    self.rescore(&mut s);
                    if s.score <= floor {
                        s.rotation = old;
                    }
                }
                4..=35 => {
                    let part = r.below(5);
                    let new = a.parts[part][r.below(a.parts[part].len())] as usize;
                    let old = s.piece[part] as usize;
                    if new == old {
                        continue;
                    }
                    let (stones, filled) = (s.stones, s.filled);
                    s.logged = 0;
                    let slots = self.slots(&s.piece) + c.parts[part][new].slots - c.parts[part][old].slots;
                    self.dress(&mut s, part, new);
                    self.fit(&mut s, slots, r);
                    self.rescore(&mut s);
                    if s.score <= floor {
                        (0..s.filled).for_each(|i| s.levels[s.stones[i] as usize] -= 1);
                        (0..filled).for_each(|i| s.levels[stones[i] as usize] += 1);
                        c.parts[part][new].skills.iter().for_each(|&(k, l)| s.levels[k as usize] -= l);
                        c.parts[part][old].skills.iter().for_each(|&(k, l)| s.levels[k as usize] += l);
                        s.piece[part] = old as u8;
                        (s.stones, s.filled) = (stones, filled);
                        self.undo(&mut s);
                    }
                }
                _ => {
                    if s.filled == 0 {
                        continue;
                    }
                    // two stones at once half of the time, since many skills pay off late;
                    // a skill the set does not have yet is tried less often than one it has
                    let new = a.stones[r.below(a.stones.len())];
                    let many = 1 + r.below(2);
                    if s.levels[new as usize] == 0 && r.below(2) == 0 {
                        continue;
                    }
                    let stones = s.stones;
                    s.logged = 0;
                    for _ in 0..many {
                        let at = r.below(s.filled);
                        let old = s.stones[at];
                        if new != old && s.levels[new as usize] < c.skills[new as usize].max {
                            self.add(&mut s, old, -1);
                            self.add(&mut s, new, 1);
                            s.stones[at] = new;
                        }
                    }
                    if s.stones == stones {
                        continue;
                    }
                    self.rescore(&mut s);
                    if s.score <= floor {
                        for i in 0..s.filled {
                            s.levels[s.stones[i] as usize] -= 1;
                            s.levels[stones[i] as usize] += 1;
                        }
                        s.stones = stones;
                        self.undo(&mut s);
                    }
                }
            }
            if s.score <= floor {
                (s.score, s.fight, s.stale, s.missing) = (score, fight, false, missing);
            } else {
                let strict = if s.missing == 0 { s.score } else { s.score * (HARD / s.lack).powi(s.missing) };
                if strict > best.score {
                    best = State { score: strict, lack: HARD, ..s };
                }
            }
        }
        self.refresh(&mut best);
        best
    }

    /// The best rotation and bonuses, and the best of some stances, for the skills as they are.
    fn settle(&self, s: &mut State, stances: &[usize]) {
        let mut best = *s;
        for &stance in stances {
            let mut t = State { stance, ..*s };
            t.sums = self.c.sums(stance, &t.levels);
            for rotation in (0..self.w.rotations.len()).filter(|&r| self.playable(r, stance)) {
                (t.rotation, t.stale) = (rotation, true);
                for value in 0..self.w.values.len() {
                    t.value = value;
                    self.rescore(&mut t);
                    if t.score * SAME > best.score {
                        best = t;
                    }
                }
            }
        }
        *s = best;
    }

    /// Every single swap, until none helps: the end of a run can leave a small one undone.
    fn polish(&self, s: &mut State) {
        loop {
            let before = s.score;
            self.settle(s, &self.stances);
            let a = &self.arenas[s.stance];
            for at in 0..MAX_SLOTS {
                if at >= s.filled {
                    break;
                }
                let mut t = *s;
                self.pull(&mut t, at);
                self.fill(&mut t, s.filled);
                if t.score * SAME > s.score {
                    *s = t;
                }
            }
            for part in 0..5 {
                for &new in &a.parts[part] {
                    let t = self.swap(s, part, new);
                    if t.score * SAME > s.score {
                        *s = t;
                    }
                }
            }
            if before >= s.score * SAME {
                return;
            }
        }
    }

    /// The same set with another piece, and the stones that suit it.
    fn swap(&self, s: &State, part: usize, new: u8) -> State {
        let mut t = *s;
        self.dress(&mut t, part, new as usize);
        let slots = self.slots(&t.piece);
        while t.filled > slots {
            // the stone that is missed least
            let without = |at: usize| { let mut u = t; self.pull(&mut u, at); self.rescore(&mut u); u };
            t = (0..t.filled).map(without).reduce(|x, y| if y.score > x.score { y } else { x }).unwrap();
        }
        self.fill(&mut t, slots);
        t
    }

    /// Fills the free slots one at a time with the stone that helps most; leaves them empty if none does.
    fn fill(&self, s: &mut State, slots: usize) {
        self.rescore(s);
        while s.filled < slots {
            let mut best = *s;
            for &k in &self.arenas[s.stance].stones {
                let mut t = *s;
                self.push(&mut t, k);
                self.rescore(&mut t);
                if t.score > best.score {
                    best = t;
                }
            }
            if best.filled == s.filled {
                return;
            }
            *s = best;
        }
    }

    /// Takes out stones that add nothing, and names the first stance that deals the same damage:
    /// nobody has to fight at low health for a set without a skill that needs it.
    fn tidy(&self, s: &mut State) {
        for at in (0..s.filled).rev() {
            let mut t = *s;
            self.pull(&mut t, at);
            self.refresh(&mut t);
            if t.score >= s.score * SAME {
                *s = t;
            }
        }
        for stance in (0..self.c.play.len()).filter(|&t| self.playable(s.rotation, t)) {
            let mut t = State { stance, ..*s };
            self.refresh(&mut t);
            if t.score >= s.score * SAME {
                *s = t;
                return;
            }
        }
    }
}

/// A set that a run ended with. Other weapons of the same context start from the good ones.
#[derive(PartialEq)]
pub struct Known {
    stance: usize,
    piece: [u8; 5],
    stones: Vec<u8>,
}
const MOST_KNOWN: usize = 600;

/// When to stop.
pub struct Plan {
    pub steps: usize, // per run
    pub first: usize, // runs when nothing is known yet
    pub least: usize, // runs otherwise
    pub most: usize,
    pub hits: usize, // runs from nothing that must agree on the best set
}

pub struct Answer {
    pub set: State,
    pub hits: usize, // of `fresh` runs from nothing, how many ended at this damage
    pub fresh: usize,
}

pub fn solve(c: &Ctx, w: &Weapon, plan: &Plan, known: &mut Vec<Known>) -> Option<Answer> {
    let s = Search::new(c, w);
    if s.stances.is_empty() {
        return None;
    }
    let mut r = Random(0x2545_f491_4f6c_dd1d);
    let sort = |l: &mut Vec<State>| l.sort_by(|a, b| b.score.total_cmp(&a.score));

    let mut elite: Vec<State> = known
        .iter()
        .filter(|k| s.stances.contains(&k.stance))
        .map(|k| {
            let mut x = s.state(k.stance, k.piece, &k.stones);
            s.settle(&mut x, &[k.stance]);
            x
        })
        .collect();
    sort(&mut elite);
    elite.dedup_by(|a, b| a.score == b.score);
    elite.truncate(8);
    elite.iter_mut().for_each(|x| s.polish(x));
    sort(&mut elite);
    elite.truncate(ELITE);

    // a set taken over from other weapons counts as one hit; a surprise asks for one more
    let (mut runs, mut fresh, mut hits, mut wanted) = (0, 0, 0, plan.hits - elite.len().min(1));
    let least = if known.is_empty() { plan.first } else { plan.least };
    while runs < least || (runs < plan.most && hits < wanted) {
        // two runs from nothing, then one from a good set
        let again = runs % 3 == 2;
        let x = if again {
            s.anneal(elite[runs / 3 % elite.len()], &mut r, plan.steps, true)
        } else {
            let stance = s.stances[fresh % s.stances.len()];
            fresh += 1;
            s.anneal(s.state(stance, std::array::from_fn(|p| s.arenas[stance].parts[p][0]), &[]), &mut r, plan.steps, true)
        };
        runs += 1;
        let top = elite.first().map_or(0.0, |b| b.score);
        if x.score * SAME > top {
            hits = !again as usize;
            wanted = plan.hits + (top > 0.0) as usize;
        } else if x.score >= top * SAME && !again {
            hits += 1;
        }
        if elite.iter().all(|b| x.score * SAME > b.score || x.score < b.score * SAME) {
            elite.push(x);
            sort(&mut elite);
            elite.truncate(ELITE);
        }
        let mut stones = x.stones().to_vec();
        stones.sort();
        let found = Known { stance: x.stance, piece: x.piece, stones };
        if known.len() < MOST_KNOWN && !known.contains(&found) {
            known.push(found);
        }
    }
    let mut set = elite[0];
    s.polish(&mut set);
    if set.score * SAME > elite[0].score {
        hits = 0;
    }
    s.tidy(&mut set);
    if set.missing > 0 {
        return None;
    }
    Some(Answer { set, hits, fresh })
}

/// Swaps that look worse than the last build of the list by more than this are not improved further.
const NEAR: f64 = 0.93;
/// More builds than asked for are kept while searching: two good ones can be connected by a weaker one.
const MARGIN: usize = 40;
/// Steps to find the stones, bonuses, rotation and stance for one choice of armor.
const DETAILS: usize = 3_000;
/// The same for a set that made the list: more runs, because its place depends on small differences.
const CAREFUL: [usize; 4] = [3_000, 3_000, 10_000, 10_000];

/// The best sets that differ in armor, best first. Starts from the sets that `solve` came across and
/// tries every other piece in each set of the list, until no swap brings a new set into it.
/// Like `solve`, this finds nearly always the best ones and proves nothing. Pieces that another
/// piece replaces without loss are not used, or most of the list would be the same build.
pub fn builds(c: &Ctx, w: &Weapon, plan: &Plan, count: usize) -> Vec<State> {
    let room = count + MARGIN;
    let mut known = Vec::new();
    let Some(answer) = solve(c, w, plan, &mut known) else { return vec![] };
    let s = Search::new(c, w);
    let mut r = Random(0x2545_f491_4f6c_dd1d);
    let mut seen = std::collections::HashSet::from([answer.set.piece]);
    let mut list = vec![(answer.set, false)]; // and whether its swaps were tried
    let sort = |l: &mut Vec<(State, bool)>| {
        l.sort_by(|a, b| b.0.score.total_cmp(&a.0.score));
        l.truncate(room);
    };
    let details = |x: State, r: &mut Random| {
        let mut y = s.anneal(x, r, DETAILS, false);
        s.settle(&mut y, &s.stances);
        y
    };
    let floor = |l: &Vec<(State, bool)>| if l.len() < room { 0.0 } else { l[room - 1].0.score };

    let mut start: Vec<State> = known.iter().filter(|k| s.stances.contains(&k.stance)).map(|k| s.state(k.stance, k.piece, &k.stones)).collect();
    start.sort_by(|a, b| b.score.total_cmp(&a.score));
    for x in start {
        if list.len() < 2 * room && x.missing == 0 && seen.insert(x.piece) {
            list.push((details(x, &mut r), false));
        }
    }
    sort(&mut list);
    while let Some(at) = list.iter().position(|x| !x.1) {
        let mut from = list[at].0;
        for steps in CAREFUL {
            let mut y = s.anneal(from, &mut r, steps, false);
            s.settle(&mut y, &s.stances);
            if y.score > from.score {
                from = y;
            }
        }
        list[at] = (from, true);
        for part in 0..5 {
            for &new in &s.arenas[from.stance].parts[part] {
                let mut piece = from.piece;
                piece[part] = new;
                if seen.contains(&piece) {
                    continue;
                }
                let x = s.swap(&from, part, new);
                // not marked as seen: from another set, with other stones, it may look better
                if x.score < floor(&list) * NEAR {
                    continue;
                }
                seen.insert(piece);
                let x = details(x, &mut r);
                if x.missing == 0 && x.score > floor(&list) {
                    list.push((x, false));
                    sort(&mut list);
                }
            }
        }
    }
    list.iter_mut().for_each(|x| s.tidy(&mut x.0));
    sort(&mut list);
    list.truncate(count);
    list.into_iter().map(|x| x.0).collect()
}
