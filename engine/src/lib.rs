mod model;
mod search;

use model::{Ctx, Weapon};
use search::{builds, solve, Known, Plan, State};

const RANKING: Plan = Plan { steps: 6_000, first: 60, least: 3, most: 45, hits: 4 };
const SINGLE: Plan = Plan { steps: 10_000, first: 100, least: 100, most: 400, hits: 25 };

static mut INPUT: Vec<f64> = Vec::new();
static mut CTX: Option<Ctx> = None;
static mut KNOWN: Vec<Known> = Vec::new();

#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn input(len: usize) -> *mut f64 {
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

fn describe(set: &State) -> Vec<f64> {
    let mut out = vec![set.score, set.stance as f64, set.value as f64, set.rotation as f64];
    out.extend(set.piece.iter().map(|&i| i as f64));
    out.push(set.stones().len() as f64);
    out.extend(set.stones().iter().map(|&s| s as f64));
    out
}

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

#[no_mangle]
#[allow(static_mut_refs)]
pub extern "C" fn score() -> f64 {
    unsafe {
        let (w, [stance, value, rotation], levels) = Weapon::read_with_set(&INPUT);
        CTX.as_ref().map_or(0.0, |c| w.score(c, stance, value, rotation, &levels))
    }
}
