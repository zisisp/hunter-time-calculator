//! Finds the armor, driftstone skills, stance, rotation and Style Customization
//! bonuses that deal the most damage with one weapon.
//!
//! The page packs everything as f64 (see `packContext` and `packWeapon` in
//! assets/build-model.js, which must stay in step with the readers in model.rs).
//! This file is the WebAssembly interface: one context at a time, numbers in, numbers out.

mod model;
mod search;

use model::{Ctx, Weapon};
use search::{builds, solve, Known, Plan, State};

/// For a ranking: what one weapon finds is a start for the next one of the same type and element.
const RANKING: Plan = Plan { steps: 6_000, first: 60, least: 3, most: 45, hits: 4 };
/// For one weapon: at least 1 and at most 4 million steps.
const SINGLE: Plan = Plan { steps: 10_000, first: 100, least: 100, most: 400, hits: 25 };

static mut INPUT: Vec<f64> = Vec::new();
static mut CTX: Option<Ctx> = None;
static mut KNOWN: Vec<Known> = Vec::new();

/// Room for `len` numbers of input. The answer is written to the same place.
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn input(len: usize) -> *mut f64 {
    // single-threaded: every worker has its own instance
    unsafe {
        INPUT.clear();
        INPUT.resize(len.max(4096), 0.0);
        INPUT.as_mut_ptr()
    }
}

#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn context() {
    unsafe {
        CTX = Some(Ctx::read(&INPUT));
        KNOWN.clear();
    }
}

/// Damage, stance, values, rotation, five pieces, number of stones, stones.
fn describe(set: &State) -> Vec<f64> {
    let mut out = vec![set.score, set.stance as f64, set.value as f64, set.rotation as f64];
    out.extend(set.piece.iter().map(|&i| i as f64));
    out.push(set.stones().len() as f64);
    out.extend(set.stones().iter().map(|&s| s as f64));
    out
}

/// The best sets that differ in armor, at most `count` (up to 100), best first and one after the other
/// as in `describe`. Returns how many numbers were written.
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn list(count: usize) -> usize {
    unsafe {
        let w = Weapon::read(&INPUT);
        let Some(c) = &CTX else { return 0 };
        let out: Vec<f64> = builds(c, &w, &SINGLE, count.min(100)).iter().flat_map(describe).collect();
        INPUT[..out.len()].copy_from_slice(&out);
        out.len()
    }
}

/// Answer: damage, stance, values, rotation, five pieces, number of stones, stones, and how many
/// of how many independent runs ended at this damage. Returns how many numbers were written, 0 if
/// nothing can be worn. `effort` 0 is for ranking many weapons, 1 for one weapon, higher numbers
/// for that many times the work. Only effort 0 depends on the weapons solved before.
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn best(effort: usize) -> usize {
    unsafe {
        let w = Weapon::read(&INPUT);
        let Some(c) = &CTX else { return 0 };
        let answer = match effort {
            0 => solve(c, &w, &RANKING, &mut KNOWN),
            n => solve(c, &w, &Plan { most: SINGLE.most * n, hits: SINGLE.hits * n, ..SINGLE }, &mut Vec::new()),
        };
        let Some(a) = answer else { return 0 };
        let mut out = describe(&a.set);
        out.extend([a.hits as f64, a.fresh as f64]);
        INPUT[..out.len()].copy_from_slice(&out);
        out.len()
    }
}

/// Damage of one given set, for the tests. Input: a weapon, then the set.
#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn score() -> f64 {
    unsafe {
        let (w, [stance, value, rotation], levels) = Weapon::read_with_set(&INPUT);
        CTX.as_ref().map_or(0.0, |c| w.score(c, stance, value, rotation, &levels))
    }
}
