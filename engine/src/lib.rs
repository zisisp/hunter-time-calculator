//! Finds the armor, driftstone skills, stance, rotation and Style Customization
//! bonuses that deal the most damage with one weapon.
//!
//! The page packs everything as f64 (see `packContext` and `packWeapon` in
//! assets/build-model.js, which must stay in step with the readers here).
//! `Search` is a multi-start local search; tools/build.test.mjs compares it with
//! brute force and compares `Ctx::score` with the plain JavaScript formula.

// Order of the sums, shared with SUMS in assets/build-model.js.
const ATK_BASE: usize = 0;
const ATK: usize = 1;
const ATK_ALL: usize = 2;
const ELE: usize = 3;
const ELE_PCT: usize = 4;
const DMG: usize = 5;
const DMG_AIR: usize = 6;
const DMG_CHG: usize = 7;
const DMG_ART: usize = 8;
const DMG_SP: usize = 9;
const ELE_PCT_CHG: usize = 10;
const AFF: usize = 11;
const AFF_WEAK: usize = 12;
const AFF_LATE: usize = 13;
const FILL: usize = 14;
const FILL_LATE: usize = 15;
const SPEED: usize = 16;
const CRIT_DMG: usize = 17;
const CRIT_ELE: usize = 18;
const LATE_UP: usize = 19;
const HP: usize = 20;
const ELE_HP: usize = 21;
const ELE_ATK: usize = 22;
const ATK_PER_AFF: usize = 23;
const FEROCITY: usize = 24;
const RECOIL: usize = 25;
const RELOAD: usize = 26;
const NO_FILL: usize = 27;
const RESUSCITATE: usize = 28;
const COALESCENCE: usize = 29;
const BLIGHT: usize = 30; // four in a row
const SP_MV: usize = 34;
const DMG_FULL: usize = 35;
const ELE_PCT_SP: usize = 36;
const DMG_NORMAL: usize = 37;
const DMG_SLICING: usize = 38;
const DMG_RANGED: usize = 39;
const SUMS: usize = 40;

pub const MAX_SKILLS: usize = 80;
type Levels = [u8; MAX_SKILLS];

struct Reader<'a>(std::slice::Iter<'a, f64>);
impl Reader<'_> {
    fn f(&mut self) -> f64 {
        *self.0.next().expect("problem is too short")
    }
    fn n(&mut self) -> usize {
        self.f() as usize
    }
    fn i(&mut self) -> i32 {
        self.f() as i32
    }
    fn arr<const N: usize>(&mut self) -> [f64; N] {
        std::array::from_fn(|_| self.f())
    }
}

#[derive(Clone)]
struct Piece {
    slots: usize,
    skills: Vec<(u8, u8)>,
}

struct Skill {
    max: u8,
    stone: bool,
    need: i32,
}

/// What a weapon type and element can wear, and what every skill does in every stance.
pub struct Ctx {
    skills: Vec<Skill>,
    play: Vec<usize>, // 0 evades, 1 cannot use perfect evades, 2 stands
    weak_spot: f64,
    late: f64,
    weakness: f64,
    seconds: f64,
    gauge: f64,
    sp_seconds: f64,
    reckless: i32,
    resuscitate: [f64; 16],
    coalescence: [f64; 16],
    rows: Vec<(u8, [f64; 5])>,
    index: Vec<(u32, u32)>, // rows of [stance * skills + skill]
    parts: Vec<Vec<Piece>>,
    stones: Vec<u8>,
    seeds: Vec<Option<Set>>, // best set of the previous weapon, per stance
}

struct Rotation {
    stances: u32,
    rate: f64,
    fill: f64,
    cat: [f64; 6],
    count: f64,
    count_seconds: f64,
    count_mv: f64,
    count_fill: f64,
    count_cat: [f64; 6],
    sp_mv: f64,
    sp_cat: [f64; 6],
    gun: [f64; 16],
}

pub struct Weapon {
    own: Vec<(u8, u8)>,
    values: Vec<[f64; 3]>,
    rotations: Vec<Rotation>,
}

#[derive(Clone, PartialEq)]
pub struct Set {
    score: f64,
    stance: usize,
    value: usize,
    rotation: usize,
    piece: [usize; 5],
    stones: Vec<u8>,
}

impl Ctx {
    pub fn read(data: &[f64]) -> Ctx {
        let mut r = Reader(data.iter());
        let (n, t, sums) = (r.n(), r.n(), r.n());
        assert!(n <= MAX_SKILLS && sums == SUMS);
        let mut c = Ctx {
            skills: vec![],
            play: vec![],
            weak_spot: r.f(),
            late: r.f(),
            weakness: r.f(),
            seconds: r.f(),
            gauge: r.f(),
            sp_seconds: r.f(),
            reckless: r.i(),
            resuscitate: r.arr(),
            coalescence: r.arr(),
            rows: vec![],
            index: vec![(0, 0); n * t],
            parts: vec![],
            stones: vec![],
            seeds: vec![None; t],
        };
        c.play = (0..t).map(|_| r.n()).collect();
        c.skills = (0..n)
            .map(|_| Skill { max: r.n() as u8, stone: r.n() == 1, need: r.i() })
            .collect();
        c.stones = (0..n).filter(|&i| c.skills[i].stone).map(|i| i as u8).collect();
        for s in 0..n {
            for st in 0..t {
                let from = c.rows.len() as u32;
                for _ in 0..r.n() {
                    let sum = r.n() as u8;
                    c.rows.push((sum, r.arr()));
                }
                c.index[st * n + s] = (from, c.rows.len() as u32);
            }
        }
        for _ in 0..5 {
            let count = r.n();
            c.parts.push(
                (0..count)
                    .map(|_| Piece {
                        slots: r.n(),
                        skills: { let k = r.n(); (0..k).map(|_| (r.n() as u8, r.n() as u8)).collect() },
                    })
                    .collect(),
            );
        }
        c
    }

    /// Damage in one fight. `evaluate` in assets/build-model.js is the readable version.
    fn score(&self, w: &Weapon, stance: usize, value: usize, rotation: usize, levels: &Levels) -> f64 {
        let s = self.sums(stance, levels);
        self.damage(w, value, rotation, &s)
    }

    #[inline]
    fn sums(&self, stance: usize, levels: &Levels) -> [f64; SUMS] {
        let n = self.skills.len();
        let mut s = [0.0; SUMS];
        for (i, k) in self.skills.iter().enumerate() {
            let l = levels[i].min(k.max);
            if l == 0 {
                continue;
            }
            if k.need != -1 && (k.need < 0 || levels[k.need as usize] < 5) {
                continue;
            }
            let (a, b) = self.index[stance * n + i];
            for (sum, v) in &self.rows[a as usize..b as usize] {
                s[*sum as usize] += v[l as usize - 1];
            }
        }
        s
    }

    #[inline]
    fn damage(&self, w: &Weapon, value: usize, rotation: usize, s: &[f64; SUMS]) -> f64 {
        let [atk, ele, crit] = w.values[value];
        let r = &w.rotations[rotation];
        let no_fill = s[NO_FILL] > 0.0;
        let late = (self.late + s[LATE_UP]).min(1.0);

        let gun = r.gun[(s[RECOIL].min(3.0) as usize) * 4 + s[RELOAD].min(3.0) as usize];
        let fill = 1.0 + s[FILL] + s[FILL_LATE] * late;
        let free = self.seconds - r.count * r.count_seconds;
        let gauge = r.fill * gun;
        let specials = if no_fill {
            0.0
        } else {
            fill * (r.count * r.count_fill + gauge * free) / (self.gauge + fill * gauge * self.sp_seconds)
        };
        let time = (free - specials * self.sp_seconds) * gun;
        let sp_mv = specials * (r.sp_mv + s[SP_MV]);
        let mv = r.count * r.count_mv + time * r.rate + sp_mv;
        let cat = |i: usize| r.count * r.count_cat[i] + time * r.cat[i] + specials * r.sp_cat[i];

        let attack = (atk * (1.0 + s[ATK_BASE]) + s[ATK] + s[ATK_PER_AFF] * crit.max(0.0)) * (1.0 + s[ATK_ALL]);
        let charged = cat(1);
        let pct = 1.0 + s[ELE_PCT] + if no_fill { 0.0 } else { s[ELE_PCT_SP] } + s[ELE_PCT_CHG] * charged / mv;
        let element = if ele > 0.0 {
            (ele * pct + s[ELE] + s[ELE_HP] * (100.0 + s[HP]) + s[ELE_ATK] * atk) * self.weakness
        } else {
            0.0
        };

        let (mut c, mut ce) = (0.0, 0.0);
        let base = crit / 100.0 + s[AFF];
        let bonus = 0.25 + s[CRIT_DMG];
        for (pw, aw) in [(1.0 - self.weak_spot, 0.0), (self.weak_spot, s[AFF_WEAK])] {
            for (pl, al) in [(1.0 - late, 0.0), (late, s[AFF_LATE])] {
                let p = pw * pl;
                let a = (base + aw + al).min(1.0);
                if a >= 0.0 {
                    c += p * a * bonus;
                    ce += p * a * (1.0 + bonus) * s[CRIT_ELE];
                } else if s[FEROCITY] > 0.0 {
                    c += p * (a * 0.25 * 0.7 - a * s[FEROCITY] * 0.3);
                } else {
                    c += p * a * 0.25;
                }
            }
        }

        let mask = (0..4).fold(0, |m, i| m | ((s[BLIGHT + i] > 0.0) as usize) << i);
        let all = s[DMG]
            + s[DMG_FULL] * if no_fill { 0.5 } else { 1.0 }
            + s[RESUSCITATE] * self.resuscitate[mask]
            + s[COALESCENCE] * self.coalescence[mask];
        let landed = mv * (1.0 + all)
            + s[DMG_AIR] * cat(0)
            + s[DMG_CHG] * charged
            + s[DMG_ART] * cat(2)
            + s[DMG_SP] * sp_mv
            + s[DMG_NORMAL] * cat(3)
            + s[DMG_SLICING] * cat(4)
            + s[DMG_RANGED] * cat(5);
        ((attack + element) * (1.0 + c) + ele * self.weakness * pct * ce) * landed * (1.0 + s[SPEED]) / 100.0
    }
}

impl Weapon {
    pub fn read(data: &[f64]) -> Weapon {
        let mut r = Reader(data.iter());
        let k = r.n();
        let own = (0..k).map(|_| (r.n() as u8, r.n() as u8)).collect();
        let k = r.n();
        let values = (0..k).map(|_| r.arr()).collect();
        let k = r.n();
        let rotations = (0..k)
            .map(|_| Rotation {
                stances: r.n() as u32,
                rate: r.f(),
                fill: r.f(),
                cat: r.arr(),
                count: r.f(),
                count_seconds: r.f(),
                count_mv: r.f(),
                count_fill: r.f(),
                count_cat: r.arr(),
                sp_mv: r.f(),
                sp_cat: r.arr(),
                gun: r.arr(),
            })
            .collect();
        Weapon { own, values, rotations }
    }
}

struct Search<'a> {
    c: &'a Ctx,
    w: &'a Weapon,
}

/// Levels from the weapon and armor (`base`) and with the driftstones added (`all`).
struct Worn {
    base: Levels,
    slots: usize,
}

impl Search<'_> {
    fn worn(&self, piece: &[usize; 5]) -> Worn {
        let mut base = [0u8; MAX_SKILLS];
        for &(s, l) in &self.w.own {
            base[s as usize] += l;
        }
        let mut slots = 0;
        for (p, &i) in piece.iter().enumerate() {
            let q = &self.c.parts[p][i];
            slots += q.slots;
            for &(s, l) in &q.skills {
                base[s as usize] += l;
            }
        }
        Worn { base, slots }
    }

    /// Reckless rules out perfect evades, so it cannot be worn in a stance built on them.
    fn allowed(&self, stance: usize, levels: &Levels) -> bool {
        !(self.c.reckless >= 0 && self.c.play[stance] == 0 && levels[self.c.reckless as usize] > 0)
    }

    /// Fills the free slots one at a time, always with the skill that helps most now.
    fn fill(&self, e: (usize, usize, usize), worn: &Worn, keep: &[u8], polish: usize) -> (f64, Vec<u8>) {
        let (c, w) = (self.c, self.w);
        let mut lv = worn.base;
        let mut stones: Vec<u8> = keep.to_vec();
        for &s in &stones {
            lv[s as usize] += 1;
        }
        let score = |lv: &Levels| c.score(w, e.0, e.1, e.2, lv);
        while stones.len() > worn.slots {
            let (mut best, mut at) = (f64::MIN, 0);
            for (i, &s) in stones.iter().enumerate() {
                if i > 0 && stones[..i].contains(&s) {
                    continue;
                }
                lv[s as usize] -= 1;
                let v = score(&lv);
                lv[s as usize] += 1;
                if v > best {
                    (best, at) = (v, i);
                }
            }
            lv[stones.swap_remove(at) as usize] -= 1;
        }
        let mut now = score(&lv);
        let best_add = |lv: &mut Levels, now: f64, skip: u8| {
            let mut best = (now, 255u8);
            for &s in &c.stones {
                if s == skip || lv[s as usize] >= c.skills[s as usize].max {
                    continue;
                }
                lv[s as usize] += 1;
                let v = score(lv);
                lv[s as usize] -= 1;
                if v > best.0 {
                    best = (v, s);
                }
            }
            best
        };
        while stones.len() < worn.slots {
            let (v, s) = best_add(&mut lv, now, 255);
            if s == 255 {
                break;
            }
            lv[s as usize] += 1;
            stones.push(s);
            now = v;
        }
        for _ in 0..polish {
            let before = now;
            for i in 0..stones.len() {
                let old = stones[i];
                lv[old as usize] -= 1;
                let (v, s) = best_add(&mut lv, now, old);
                if s != 255 {
                    lv[s as usize] += 1;
                    stones[i] = s;
                    now = v;
                } else {
                    lv[old as usize] += 1;
                }
            }
            if now <= before {
                break;
            }
        }
        (now, stones)
    }

    /// Best rotation and Style Customization bonuses for the set as it is.
    fn settle(&self, set: &mut Set) {
        let worn = self.worn(&set.piece);
        let mut lv = worn.base;
        set.stones.iter().for_each(|&s| lv[s as usize] += 1);
        let sums = self.c.sums(set.stance, &lv);
        for r in 0..self.w.rotations.len() {
            if self.w.rotations[r].stances >> set.stance & 1 == 0 {
                continue;
            }
            for v in 0..self.w.values.len() {
                let score = self.c.damage(self.w, v, r, &sums);
                if score > set.score {
                    set.score = score;
                    set.value = v;
                    set.rotation = r;
                }
            }
        }
    }

    /// Swaps one part at a time, refilling the slots, until nothing gets better.
    fn climb(&self, set: &mut Set) {
        const LOOK: usize = 6;
        loop {
            let before = set.score;
            self.settle(set);
            let e = (set.stance, set.value, set.rotation);
            for part in 0..5 {
                let mut list: Vec<(f64, usize, Vec<u8>)> = vec![];
                for i in 0..self.c.parts[part].len() {
                    let mut piece = set.piece;
                    piece[part] = i;
                    let worn = self.worn(&piece);
                    if !self.allowed(set.stance, &worn.base) {
                        continue;
                    }
                    let (v, stones) = self.fill(e, &worn, &set.stones, 0);
                    list.push((v, i, stones));
                }
                list.sort_by(|a, b| b.0.total_cmp(&a.0));
                for (_, i, stones) in list.into_iter().take(LOOK) {
                    let mut piece = set.piece;
                    piece[part] = i;
                    let (v, stones) = self.fill(e, &self.worn(&piece), &stones, 3);
                    if v > set.score * (1.0 + 1e-12) {
                        set.score = v;
                        set.piece = piece;
                        set.stones = stones;
                    }
                }
            }
            if set.score <= before * (1.0 + 1e-12) {
                return;
            }
        }
    }

    /// Moves the climb cannot make: whole skills at once, and two parts at once.
    fn deepen(&self, set: &mut Set, pairs: usize) {
        loop {
            let before = set.score;
            let e = (set.stance, set.value, set.rotation);
            // give one skill as many slots as it can use, then rebuild the rest around it
            for &s in &self.c.stones {
                let worn = self.worn(&set.piece);
                let room = self.c.skills[s as usize].max.saturating_sub(worn.base[s as usize]) as usize;
                for n in 2..=room.min(worn.slots) {
                    let (v, stones) = self.fill(e, &worn, &vec![s; n], 3);
                    if v > set.score * (1.0 + 1e-12) {
                        set.score = v;
                        set.stones = stones;
                    }
                }
            }
            if pairs > 0 {
                for a in 0..5 {
                    for b in a + 1..5 {
                        let near = |part: usize| {
                            let mut l: Vec<(f64, usize)> = (0..self.c.parts[part].len())
                                .filter_map(|i| {
                                    let mut piece = set.piece;
                                    piece[part] = i;
                                    let worn = self.worn(&piece);
                                    self.allowed(set.stance, &worn.base).then(|| (self.fill(e, &worn, &set.stones, 0).0, i))
                                })
                                .collect();
                            l.sort_by(|x, y| y.0.total_cmp(&x.0));
                            l.truncate(pairs);
                            l
                        };
                        let (la, lb) = (near(a), near(b));
                        for &(_, i) in &la {
                            for &(_, j) in &lb {
                                let mut piece = set.piece;
                                piece[a] = i;
                                piece[b] = j;
                                let worn = self.worn(&piece);
                                if !self.allowed(set.stance, &worn.base) {
                                    continue;
                                }
                                let (v, stones) = self.fill(e, &worn, &set.stones, 1);
                                if v > set.score * (1.0 + 1e-12) {
                                    set.score = v;
                                    set.piece = piece;
                                    set.stones = stones;
                                }
                            }
                        }
                    }
                }
            }
            if set.score <= before * (1.0 + 1e-12) {
                return;
            }
            self.climb(set);
        }
    }

    fn start(&self, stance: usize, piece: [usize; 5], stones: &[u8]) -> Option<Set> {
        let rotation = (0..self.w.rotations.len()).find(|&r| self.w.rotations[r].stances >> stance & 1 == 1)?;
        let worn = self.worn(&piece);
        if !self.allowed(stance, &worn.base) {
            return None;
        }
        let (score, stones) = self.fill((stance, 0, rotation), &worn, stones, 1);
        Some(Set { score, stance, value: 0, rotation, piece, stones })
    }

    /// A first set for a stance: any allowed piece per part.
    fn plain(&self, stance: usize) -> Option<Set> {
        let mut piece = [0; 5];
        for p in 0..5 {
            piece[p] = (0..self.c.parts[p].len()).find(|&i| {
                self.c.reckless < 0 || self.c.play[stance] != 0 || !self.c.parts[p][i].skills.iter().any(|k| k.0 as i32 == self.c.reckless)
            })?;
        }
        self.start(stance, piece, &[])
    }
}

/// `effort` 0 is for ranking many weapons, 1 for one weapon, more adds random restarts.
pub fn solve(c: &mut Ctx, w: &Weapon, effort: usize) -> Option<Set> {
    let mut all: Vec<Set> = vec![];
    {
        let s = Search { c, w };
        for t in 0..c.play.len() {
            let mut starts: Vec<Set> = vec![];
            if let Some(seed) = &c.seeds[t] {
                starts.extend(s.start(t, seed.piece, &seed.stones));
            }
            if effort > 0 || starts.is_empty() {
                starts.extend(s.plain(t));
            }
            starts.iter_mut().for_each(|x| s.climb(x));
            all.extend(starts.into_iter().max_by(|a, b| a.score.total_cmp(&b.score)));
        }
        all.sort_by(|a, b| b.score.total_cmp(&a.score));
        let close = all.first()?.score * if effort > 0 { 0.93 } else { 0.98 };
        // a set that is good in one stance is often a good start for the others
        let sets: Vec<Set> = all.iter().take(if effort > 0 { 3 } else { 1 }).cloned().collect();
        for t in 0..c.play.len() {
            for from in &sets {
                if let Some(mut x) = s.start(t, from.piece, &from.stones) {
                    s.climb(&mut x);
                    all.push(x);
                }
            }
        }
        all.sort_by(|a, b| b.score.total_cmp(&a.score));
        let mut seen: Vec<usize> = vec![];
        for x in all.iter_mut() {
            if x.score >= close && !seen.contains(&x.stance) {
                seen.push(x.stance);
                s.deepen(x, if effort > 0 { 10 } else { 0 });
            }
        }
        let mut random = 0x2545_f491_4f6c_dd1du64;
        for _ in 0..effort.saturating_sub(1) {
            let mut next = |n: usize| {
                random ^= random << 13;
                random ^= random >> 7;
                random ^= random << 17;
                (random % n as u64) as usize
            };
            let t = next(c.play.len());
            let piece = std::array::from_fn(|p| next(c.parts[p].len()));
            if let Some(mut x) = s.start(t, piece, &[]) {
                s.climb(&mut x);
                s.deepen(&mut x, 4);
                all.push(x);
            }
        }
        all.sort_by(|a, b| b.score.total_cmp(&a.score));
    }
    for t in 0..c.play.len() {
        if let Some(x) = all.iter().find(|x| x.stance == t) {
            c.seeds[t] = Some(x.clone());
        }
    }
    all.into_iter().next()
}

// ---------------------------------------------------------------------------
// WebAssembly interface: one context at a time, numbers in, numbers out.

static mut INPUT: Vec<f64> = Vec::new();
static mut CTX: Option<Ctx> = None;

/// Room for `len` numbers of input. The answer is written to the same place.
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn input(len: usize) -> *mut f64 {
    // single-threaded: every worker has its own instance
    unsafe {
        INPUT.clear();
        INPUT.resize(len.max(64), 0.0);
        INPUT.as_mut_ptr()
    }
}

#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn context() {
    unsafe { CTX = Some(Ctx::read(&INPUT)) }
}

/// Answer: damage, stance, values, rotation, five pieces, number of stones, stones.
/// Returns how many numbers were written, 0 if nothing can be worn.
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn best(effort: usize) -> usize {
    unsafe {
        let w = Weapon::read(&INPUT);
        let Some(set) = CTX.as_mut().and_then(|c| solve(c, &w, effort)) else { return 0 };
        let mut out = vec![set.score, set.stance as f64, set.value as f64, set.rotation as f64];
        out.extend(set.piece.iter().map(|&i| i as f64));
        out.push(set.stones.len() as f64);
        out.extend(set.stones.iter().map(|&s| s as f64));
        INPUT[..out.len()].copy_from_slice(&out);
        out.len()
    }
}
