pub const ATK_BASE: usize = 0;
pub const ATK: usize = 1;
pub const ATK_ALL: usize = 2;
pub const ELE: usize = 3;
pub const ELE_PCT: usize = 4;
pub const DMG: usize = 5;
pub const DMG_AIR: usize = 6;
pub const DMG_CHG: usize = 7;
pub const DMG_ART: usize = 8;
pub const DMG_SP: usize = 9;
pub const ELE_PCT_CHG: usize = 10;
pub const AFF: usize = 11;
pub const AFF_WEAK: usize = 12;
pub const AFF_LATE: usize = 13;
pub const FILL: usize = 14;
pub const FILL_LATE: usize = 15;
pub const SPEED: usize = 16;
pub const CRIT_DMG: usize = 17;
pub const CRIT_ELE: usize = 18;
pub const LATE_UP: usize = 19;
pub const HP: usize = 20;
pub const ELE_HP: usize = 21;
pub const ELE_ATK: usize = 22;
pub const ATK_PER_AFF: usize = 23;
pub const FEROCITY: usize = 24;
pub const RECOIL: usize = 25;
pub const RELOAD: usize = 26;
pub const NO_FILL: usize = 27;
pub const RESUSCITATE: usize = 28;
pub const COALESCENCE: usize = 29;
pub const BLIGHT: usize = 30;
pub const SP_MV: usize = 34;
pub const DMG_FULL: usize = 35;
pub const ELE_PCT_SP: usize = 36;
pub const DMG_NORMAL: usize = 37;
pub const DMG_SLICING: usize = 38;
pub const DMG_RANGED: usize = 39;
pub const GUARD_MV: usize = 40;
pub const ATK_SHIELD: usize = 41;
pub const DMG_MORPH: usize = 42;
pub const AFF_MORPH: usize = 43;
pub const DMG_LAST: usize = 44;
pub const DMG_FIRST: usize = 45;
pub const STUN_MV: usize = 46;
pub const STUN_UP: usize = 47;
pub const PARRY_MV: usize = 48;
pub const WAKE_MV: usize = 49;
pub const GIFT: usize = 50;
pub const SUMS: usize = 51;
const BLAST: f64 = 1.3;
const CATS: usize = 10;
pub const ROOM: usize = 64;

pub const MAX_SKILLS: usize = 128;
pub const LOG: usize = 64;
pub const MAX_SLOTS: usize = 32;
pub type Levels = [u8; MAX_SKILLS];
pub type Sums = [f64; ROOM];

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

pub struct Piece {
    pub slots: usize,
    pub skills: Vec<(u8, u8)>,
}

pub struct Skill {
    pub max: u8,
    pub stone: bool,
    pub need: i32,
    pub want: u8,
    pub gates: Vec<u8>,
}

pub struct Ctx {
    pub skills: Vec<Skill>,
    pub play: Vec<usize>,
    weak_spot: f64,
    late: f64,
    weakness: f64,
    seconds: f64,
    gauge: f64,
    sp_seconds: f64,
    after_special: f64,
    zone: f64,
    pub reckless: i32,
    resuscitate: [f64; 16],
    coalescence: [f64; 16],
    effects: Vec<Effect>,
    pub parts: Vec<Vec<Piece>>,
    pub stones: Vec<u8>,
    pub wanted: Vec<u8>,
}

#[derive(Clone, PartialEq)]
pub struct Effect {
    pub sum: [u8; ROWS],
    pub add: [[f64; ROWS]; 6],
    pub fight: bool,
}
const ROWS: usize = 2;
const SPARE: usize = SUMS;

pub struct Rotation {
    pub stances: u32,
    rate: f64,
    fill: f64,
    cat: [f64; CATS],
    shells: [f64; 4],
    opener: [f64; 2],
    count: f64,
    count_seconds: f64,
    count_mv: f64,
    count_fill: f64,
    count_cat: [f64; CATS],
    count_shells: [f64; 4],
    count_opener: [f64; 2],
    sp_mv: f64,
    sp_cat: [f64; CATS],
    sp_shells: f64,
    sp_opener: [f64; 2],
    dodges: f64,
    parries: f64,
    boost: f64,
    countered: bool,
    gun: [f64; 16],
}

pub struct Weapon {
    pub own: Vec<(u8, u8)>,
    pub values: Vec<[f64; 5]>,
    pub rotations: Vec<Rotation>,
}

#[derive(Clone, Copy, Default)]
pub struct Fight {
    no_fill: bool,
    after_special: f64,
    late: f64,
    mv: f64,
    sp_mv: f64,
    cat: [f64; CATS],
    charged: f64,
    shield: f64,
    shells: [f64; 4],
    sp_shells: f64,
    opener: [f64; 2],
    dodged: [f64; 2],
    parries: f64,
    boost: f64,
}

pub const FIGHT_SUMS: u64 =
    1 << FILL | 1 << FILL_LATE | 1 << LATE_UP | 1 << RECOIL | 1 << RELOAD | 1 << NO_FILL | 1 << SP_MV | 1 << GIFT;

impl Effect {
    #[inline]
    pub fn apply(&self, s: &mut Sums, from: usize, to: usize) {
        for i in 0..ROWS {
            s[self.sum[i] as usize & (ROOM - 1)] += self.add[to][i] - self.add[from][i];
        }
    }

    pub fn rows(&self) -> impl Iterator<Item = (usize, [f64; 6])> + '_ {
        (0..ROWS).filter(|&i| self.sum[i] as usize != SPARE).map(|i| (self.sum[i] as usize, std::array::from_fn(|l| self.add[l][i])))
    }
}

pub const TWO_SIDED: u64 = 1 << AFF | 1 << AFF_WEAK | 1 << AFF_LATE | 1 << LATE_UP | 1 << FILL | 1 << FILL_LATE | 1 << NO_FILL | 1 << AFF_MORPH | 1 << GIFT;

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
            after_special: r.f(),
            zone: r.f(),
            resuscitate: r.arr(),
            coalescence: r.arr(),
            effects: vec![Effect { sum: [SPARE as u8; ROWS], add: [[0.0; ROWS]; 6], fight: false }; n * t],
            parts: vec![],
            stones: vec![],
            wanted: vec![],
        };
        c.play = (0..t).map(|_| r.n()).collect();
        c.skills = (0..n).map(|_| Skill { max: r.n() as u8, stone: r.n() == 1, need: r.i(), want: r.n() as u8, gates: vec![] }).collect();
        for i in 0..n {
            if c.skills[i].need >= 0 {
                let base = c.skills[i].need as usize;
                c.skills[base].gates.push(i as u8);
            }
        }
        c.wanted = (0..n).filter(|&i| c.skills[i].want > 0).map(|i| i as u8).collect();
        c.stones = (0..n).filter(|&i| c.skills[i].stone).map(|i| i as u8).collect();
        for s in 0..n {
            for st in 0..t {
                let e = &mut c.effects[st * n + s];
                for row in 0..r.n() {
                    assert!(row < ROWS, "raise ROWS");
                    e.sum[row] = r.n() as u8;
                    (1..6).for_each(|l| e.add[l][row] = r.f());
                    e.fight |= FIGHT_SUMS >> e.sum[row] & 1 == 1;
                }
            }
        }
        for _ in 0..5 {
            let count = r.n();
            let mut piece = || Piece {
                slots: r.n(),
                skills: (0..r.n()).map(|_| (r.n() as u8, r.n() as u8)).collect(),
            };
            c.parts.push((0..count).map(|_| piece()).collect());
        }
        let most = |f: fn(&Piece) -> usize| c.parts.iter().map(|p| p.iter().map(f).max().unwrap_or(0)).collect::<Vec<_>>();
        let (slots, skills) = (most(|q| q.slots), most(|q| q.skills.len()));
        assert!(slots.iter().sum::<usize>() <= MAX_SLOTS && c.parts.iter().all(|p| p.len() <= 256));
        assert!((0..5).all(|p| 2 * ROWS * (2 * skills[p] + slots[p]) <= LOG));
        c
    }

    #[inline]
    pub fn effect(&self, stance: usize, skill: usize) -> &Effect {
        &self.effects[stance * self.skills.len() + skill]
    }

    #[inline]
    pub fn active(&self, levels: &Levels, skill: usize) -> usize {
        let k = &self.skills[skill];
        if k.need != -1 && (k.need < 0 || levels[k.need as usize] < 5) {
            return 0;
        }
        levels[skill].min(k.max) as usize
    }

    pub fn sums(&self, stance: usize, levels: &Levels) -> Sums {
        let mut s = [0.0; ROOM];
        for i in 0..self.skills.len() {
            let l = self.active(levels, i);
            if l > 0 {
                self.effect(stance, i).apply(&mut s, 0, l);
            }
        }
        s
    }

    #[inline]
    pub fn missing(&self, levels: &Levels) -> i32 {
        self.wanted.iter().map(|&s| self.skills[s as usize].want.saturating_sub(levels[s as usize]) as i32).sum()
    }

    pub fn allowed(&self, stance: usize, levels: &Levels) -> bool {
        self.reckless < 0 || self.play[stance] != 0 || levels[self.reckless as usize] == 0
    }

    pub fn best_stances(&self, w: &Weapon) -> Vec<usize> {
        let playable = |t: usize| w.rotations.iter().enumerate().fold(0u64, |m, (i, r)| m | ((r.stances >> t & 1) as u64) << i);
        let beats = |a: usize, b: usize| {
            playable(b) & !playable(a) == 0
                && (self.reckless < 0 || self.play[a] != 0 || self.play[b] == 0)
                && (0..self.skills.len()).all(|s| {
                    let (x, y) = (self.effect(a, s), self.effect(b, s));
                    x == y || (y.rows().count() == 0 && x.rows().all(|(sum, v)| sum != NO_FILL && v.iter().all(|&v| v >= 0.0)))
                })
        };
        let n = self.play.len();
        (0..n).filter(|&b| playable(b) != 0 && !(0..n).any(|a| a != b && beats(a, b) && (a < b || !beats(b, a)))).collect()
    }
}

impl Weapon {
    pub fn read(data: &[f64]) -> Weapon {
        Self::parse(&mut Reader(data.iter()))
    }

    pub fn read_with_set(data: &[f64]) -> (Weapon, [usize; 3], Levels) {
        let mut r = Reader(data.iter());
        let w = Self::parse(&mut r);
        let at = [r.n(), r.n(), r.n()];
        let mut levels = [0; MAX_SKILLS];
        for _ in 0..r.n() {
            let s = r.n();
            levels[s] = r.n() as u8;
        }
        (w, at, levels)
    }

    fn parse(r: &mut Reader) -> Weapon {
        let own = (0..r.n()).map(|_| (r.n() as u8, r.n() as u8)).collect();
        let values = (0..r.n()).map(|_| r.arr()).collect();
        let rotations = (0..r.n())
            .map(|_| Rotation {
                stances: r.n() as u32,
                rate: r.f(),
                fill: r.f(),
                cat: r.arr(),
                shells: r.arr(),
                opener: r.arr(),
                count: r.f(),
                count_seconds: r.f(),
                count_mv: r.f(),
                count_fill: r.f(),
                count_cat: r.arr(),
                count_shells: r.arr(),
                count_opener: r.arr(),
                sp_mv: r.f(),
                sp_cat: r.arr(),
                sp_shells: r.f(),
                sp_opener: r.arr(),
                dodges: r.f(),
                parries: r.f(),
                boost: r.f(),
                countered: r.n() == 1,
                gun: r.arr(),
            })
            .collect();
        Weapon { own, values, rotations }
    }

    pub fn useful_sums(&self, stance: usize) -> u64 {
        let mut bits = (1 << SUMS) - 1;
        let mut drop = |sum: usize, used: bool| if !used { bits &= !(1u64 << sum) };
        let any = |f: &dyn Fn(&Rotation) -> bool| self.rotations.iter().any(|r| r.stances >> stance & 1 == 1 && f(r));
        for (i, sum) in [DMG_AIR, DMG_CHG, DMG_ART, DMG_NORMAL, DMG_SLICING, DMG_RANGED].into_iter().enumerate() {
            drop(sum, any(&|r| r.cat[i] > 0.0 || r.count_cat[i] > 0.0 || r.sp_cat[i] > 0.0));
        }
        for (i, sum) in [(6, ATK_SHIELD), (7, DMG_MORPH), (7, AFF_MORPH), (8, DMG_LAST), (9, STUN_MV), (9, STUN_UP)] {
            drop(sum, any(&|r| r.cat[i] > 0.0 || r.count_cat[i] > 0.0 || r.sp_cat[i] > 0.0));
        }
        drop(DMG_FIRST, any(&|r| r.dodges > 0.0));
        drop(PARRY_MV, any(&|r| r.parries > 0.0));
        if any(&|r| r.shells[3] > 0.0 || r.count_shells[3] > 0.0) {
            bits |= 1 << DMG_LAST;
        }
        for (i, sum) in [DMG_ART, DMG_AIR, DMG_CHG].into_iter().enumerate() {
            if any(&|r| r.shells[i] > 0.0 || r.count_shells[i] > 0.0 || i == 0 && r.sp_shells > 0.0) {
                bits |= 1 << sum;
            }
        }
        let mut drop = |sum: usize, used: bool| if !used { bits &= !(1u64 << sum) };
        drop(ELE_PCT_CHG, any(&|r| r.cat[1] > 0.0 || r.count_cat[1] > 0.0 || r.sp_cat[1] > 0.0));
        let element = self.values.iter().any(|v| v[1] > 0.0);
        [ELE, ELE_PCT, ELE_PCT_CHG, CRIT_ELE, ELE_HP, HP, ELE_ATK, ELE_PCT_SP].into_iter().for_each(|sum| drop(sum, element));
        drop(ATK_PER_AFF, self.values.iter().any(|v| v[2] > 0.0));
        bits
    }

    pub fn fight(&self, c: &Ctx, rotation: usize, s: &Sums) -> Fight {
        let r = &self.rotations[rotation];
        let no_fill = s[NO_FILL] > 0.0;
        let late = (c.late + s[LATE_UP]).min(1.0);
        let gun = r.gun[(s[RECOIL].min(3.0) as usize) * 4 + s[RELOAD].min(3.0) as usize];
        let fill = 1.0 + s[FILL] + s[FILL_LATE] * late;
        let free = c.seconds - r.count * r.count_seconds;
        let gauge = r.fill * gun;
        let specials = if no_fill {
            s[GIFT] / c.gauge
        } else {
            (fill * (r.count * r.count_fill + gauge * free) + s[GIFT]) / (c.gauge + fill * gauge * c.sp_seconds)
        };
        let time = (free - specials * c.sp_seconds) * gun;
        let sp_mv = specials * (r.sp_mv + s[SP_MV]);
        let mv = r.count * r.count_mv + time * r.rate + sp_mv;
        let cat: [f64; CATS] = std::array::from_fn(|i| r.count * r.count_cat[i] + time * r.cat[i] + specials * r.sp_cat[i]);
        let (charged, shield) = if mv > 0.0 { (cat[1] / mv, cat[6] / mv) } else { (0.0, 0.0) };
        let opener = if r.countered { r.count_opener } else { r.opener };
        let on_special = if r.sp_opener[0] + r.sp_opener[1] > opener[0] + opener[1] { specials.min(r.dodges) } else { 0.0 };
        let dodged = std::array::from_fn(|i| (r.dodges - on_special) * opener[i] + on_special * r.sp_opener[i]);
        let shells = std::array::from_fn(|i| r.count * r.count_shells[i] + time * r.shells[i]);
        Fight { no_fill, after_special: (specials * c.after_special).min(1.0), late, sp_mv, mv, cat, charged, shield, shells, sp_shells: specials * r.sp_shells, opener: r.opener, dodged, parries: r.parries, boost: r.boost * (1.0 - shield) }
    }

    #[inline]
    pub fn damage(&self, c: &Ctx, value: usize, f: &Fight, s: &Sums) -> f64 {
        let [atk, ele, crit, shell, sp_shell] = self.values[value];
        let attack_with = |more: f64| (atk * (1.0 + s[ATK_BASE] + more) + s[ATK] + s[ATK_PER_AFF] * crit.max(0.0)) * (1.0 + s[ATK_ALL]);
        let attack = attack_with(s[ATK_SHIELD] * f.shield + f.boost);
        let (mut own, mut element) = (0.0, 0.0);
        if ele > 0.0 {
            let pct = 1.0 + s[ELE_PCT] + s[ELE_PCT_SP] * f.after_special + s[ELE_PCT_CHG] * f.charged;
            own = ele * pct * c.weakness;
            element = own + (s[ELE] + s[ELE_HP] * (100.0 + s[HP]) + s[ELE_ATK] * atk) * c.weakness;
        }

        let bonus = 0.25 + s[CRIT_DMG];
        let (weak, late) = (s[AFF_WEAK], s[AFF_LATE]);
        let (pw, pl) = (c.weak_spot, f.late);
        let fierce = if s[FEROCITY] > 0.0 { 0.25 * 0.7 - s[FEROCITY] * 0.3 } else { 0.25 };
        let strength = |base: f64| {
            let state = [
                ((1.0 - pw) * (1.0 - pl), base),
                (pw * (1.0 - pl), base + weak),
                ((1.0 - pw) * pl, base + late),
                (pw * pl, base + weak + late),
            ];
            let (mut plus, mut minus) = (0.0, 0.0);
            for (p, a) in state {
                let a = if a < 1.0 { a } else { 1.0 };
                plus += p * if a > 0.0 { a } else { 0.0 };
                minus += p * if a > 0.0 { 0.0 } else { a };
            }
            (attack + element) * (1.0 + plus * bonus + minus * fierce) + own * plus * (1.0 + bonus) * s[CRIT_ELE]
        };
        let base = crit / 100.0 + s[AFF];
        let hit = strength(base);

        let mask = (0..4).fold(0, |m, i| m | ((s[BLIGHT + i] > 0.0) as usize) << i);
        let all = s[DMG]
            + s[DMG_FULL] * if f.no_fill { 0.5 } else { 1.0 }
            + s[RESUSCITATE] * c.resuscitate[mask]
            + s[COALESCENCE] * c.coalescence[mask];
        let landed = f.mv * (1.0 + all)
            + s[DMG_AIR] * f.cat[0]
            + s[DMG_CHG] * f.cat[1]
            + s[DMG_ART] * f.cat[2]
            + s[DMG_SP] * f.sp_mv
            + s[DMG_NORMAL] * f.cat[3]
            + s[DMG_SLICING] * f.cat[4]
            + s[DMG_RANGED] * f.cat[5]
            + s[DMG_MORPH] * f.cat[7]
            + s[DMG_LAST] * f.cat[8]
            + s[DMG_FIRST] * f.dodged[0]
            + s[WAKE_MV] * f.opener[0];
        let morph = if s[AFF_MORPH] > 0.0 && f.cat[7] > 0.0 {
            (strength(base + s[AFF_MORPH]) - hit) * f.cat[7] * (1.0 + all + s[DMG_MORPH])
        } else {
            0.0
        };
        let stun = (attack + element) * s[STUN_MV] * (1.0 + s[STUN_UP]) * f.cat[9] * (1.0 + all) * BLAST;
        let burst = shell * (f.shells[0] * (1.0 + all + s[DMG_ART]) + s[DMG_AIR] * f.shells[1] + s[DMG_CHG] * f.shells[2] + s[DMG_LAST] * f.shells[3] + s[DMG_FIRST] * f.dodged[1] + s[WAKE_MV] * f.opener[1])
            + sp_shell * f.sp_shells * (1.0 + all + s[DMG_ART] + s[DMG_SP]);
        ((hit * landed + morph) * c.zone + stun + burst) * (1.0 + s[SPEED]) / 100.0 + attack_with(0.0) * (s[GUARD_MV] + s[PARRY_MV] * f.parries) * BLAST / 100.0
    }

    pub fn score(&self, c: &Ctx, stance: usize, value: usize, rotation: usize, levels: &Levels) -> f64 {
        let s = c.sums(stance, levels);
        self.damage(c, value, &self.fight(c, rotation, &s), &s)
    }
}
