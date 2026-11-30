// Micro Mayhem's micro-games: tiny challenges of a few strokes, each one a real cox call or coaching
// cue, judged against each rower's OWN warm-up numbers (so a beginner can pass as easily as a racer).
// Pure functions: the round (rounds/microMayhem.ts) feeds them the strokes since the word was shouted.

import type { Intent, StrokeEvent } from '../erg/types';
import { isOnTarget } from './scoring';
import { strokeDistance } from './rounds/common';
import type { Baseline, Gauge } from './types';

export type MicroId =
  | 'long' | 'slide' | 'quick' | 'punch' | 'light' | 'full' | 'upTwo' | 'downTwo'
  | 'glide' | 'pause' | 'twins' | 'snowball' | 'tree';

export interface MicroJudgeInput {
  strokes: StrokeEvent[];      // the counted strokes so far (after the word, oldest first)
  base: Baseline;              // this rower's normal stroke
  rateAtCall: number;          // the rower's rate when the word was shouted
  tolerance: number;           // rate tolerance for the difficulty (Easy 2, Normal 1, Hard 0.5)
}

export interface MicroDef {
  id: MicroId;
  /** Strokes that count for this micro-game. */
  strokes: number;
  /** How many of them must qualify (for "each stroke" games). */
  need: (tolerance: number) => number;
  /** Does one stroke qualify? (i = its place in the counted strokes) */
  ok?: (e: StrokeEvent, i: number, x: MicroJudgeInput) => boolean;
  /** For games judged on the strokes together (Twins, Snowball): pass or not, once all are in. */
  whole?: (x: MicroJudgeInput) => boolean;
  /** What bots do. */
  intent: (rateAtCall: number, done: number) => Intent;
  /** The lane's tuner for the latest stroke (optional). */
  gauge?: (e: StrokeEvent | undefined, x: MicroJudgeInput) => Gauge | undefined;
  /** The boss: longer, and worth double. */
  boss?: boolean;
}

/** One stroke's rate. If the PM5 sent no stroke times (its extra packet was lost), use the decoder's rate. */
export const rateOfE = (e: StrokeEvent) => {
  const cycle = e.driveTimeS + e.recoveryTimeS;
  return cycle > 0 ? 60 / cycle : e.instRate;
};
/** Did the PM5 send this stroke's drive and recovery times? (Games about timing need them.) */
const hasTimes = (e: StrokeEvent) => e.driveTimeS > 0 && e.recoveryTimeS > 0;
const pct = (v: number, of: number) => Math.round((v / of) * 100);
/** Normal drive and recovery times from the warm-up rate and ratio. */
export const normalDriveS = (b: Baseline) => 60 / b.rate / (1 + b.ratio);
export const normalRecoveryS = (b: Baseline) => 60 / b.rate - normalDriveS(b);
/** "Keep the rate": within 2 strokes a minute of the rate at the call (3 on Easy). */
const keepsRate = (e: StrokeEvent, x: MicroJudgeInput) => Math.abs(rateOfE(e) - x.rateAtCall) <= 1.5 + x.tolerance / 2 + 0.01;
/** Normal distance per stroke at the rate of the call: a higher rate means a shorter stroke cycle,
 *  so the warm-up distance is scaled by warm-up rate / rate now. */
const glideNormal = (x: MicroJudgeInput) => x.base.strokeDistanceM * (x.base.rate / Math.max(10, x.rateAtCall));
/** Slow slide: recovery at least twice the drive, and clearly slower than your own normal (+20%). */
export const slideRatio = (b: Baseline) => Math.round(Math.max(2, b.ratio * 1.2) * 10) / 10;
/** Each-stroke games: all strokes on Hard, one may miss on Normal and Easy (3+ strokes). */
const allButOne = (n: number) => (tol: number) => (tol < 1 || n < 3 ? n : n - 1);

/** Quick drive: the drive at least 10% shorter than normal, shown as drive speed (100 / 0.9 = 111%). */
const QUICK_SPEED = 111;
/** Pause at Backstop: this many seconds longer on the slide than your normal recovery. */
const PAUSE_S = 1.5;
/** Twins: how much the three strokes may differ (7% Normal, 9% Easy, 6% Hard). */
const twinsLimit = (tolerance: number) => 0.05 + 0.02 * tolerance;

/** Christmas Tree: the boss's rate pattern, one target per stroke. */
export const TREE = [20, 22, 24, 26, 26, 24, 22, 20];

const pressureGauge = (target: number, atLeast: boolean, tol = 0) => (e: StrokeEvent | undefined, x: MicroJudgeInput): Gauge => ({
  kind: 'pressure', value: e ? pct(e.powerW, x.base.powerW) : undefined, target, tolerance: tol, closeBand: 10, span: 50, atLeast, label: `${target}%`,
});

export const MICROS: Record<MicroId, MicroDef> = {
  long: {
    id: 'long', strokes: 3, need: allButOne(3),
    ok: (e, _i, x) => (e.driveLengthM ?? 0) >= x.base.driveLengthM * 1.05,
    intent: (r) => ({ targetRate: r - 2, pressure: 1.1, reach: true }),
    gauge: (e, x) => ({ kind: 'distance', value: e?.driveLengthM ? pct(e.driveLengthM, x.base.driveLengthM) : undefined, target: 105, tolerance: 0, closeBand: 4, span: 15, atLeast: true, label: '105%' }),
  },
  slide: {
    id: 'slide', strokes: 3, need: allButOne(3),
    ok: (e, _i, x) => hasTimes(e) && e.recoveryTimeS / e.driveTimeS >= slideRatio(x.base) - 0.001,
    intent: (r) => ({ targetRate: Math.min(r, 20), ratio: 2.8 }),
    gauge: (e, x) => ({ kind: 'ratio', value: e && hasTimes(e) ? Math.round((e.recoveryTimeS / e.driveTimeS) * 10) / 10 : undefined, target: slideRatio(x.base), tolerance: 0, closeBand: 0.3, span: 1.2, atLeast: true, label: `1:${slideRatio(x.base)}` }),
  },
  quick: {
    id: 'quick', strokes: 3, need: allButOne(3),
    ok: (e, _i, x) => hasTimes(e) && e.driveTimeS <= normalDriveS(x.base) * 0.9 && e.powerW >= x.base.powerW * 0.95,
    intent: (r) => ({ targetRate: r + 2, pressure: 1.3, quick: true }),
    // Drive speed: your normal drive time / this drive time. 111% = a drive 10% shorter than normal.
    gauge: (e, x) => ({ kind: 'drive', value: e && hasTimes(e) ? pct(normalDriveS(x.base), e.driveTimeS) : undefined, target: QUICK_SPEED, tolerance: 0, closeBand: 6, span: 25, atLeast: true, label: `${QUICK_SPEED}%` }),
  },
  punch: {
    id: 'punch', strokes: 3, need: () => 1,
    ok: (e, _i, x) => (e.peakForceLbf ?? 0) >= x.base.peakForceLbf * 1.3,
    intent: (r) => ({ targetRate: r, pressure: 1.45 }),
    gauge: (e, x) => ({ kind: 'pressure', value: e?.peakForceLbf ? pct(e.peakForceLbf, x.base.peakForceLbf) : undefined, target: 130, tolerance: 0, closeBand: 10, span: 50, atLeast: true, label: '130%' }),
  },
  light: {
    id: 'light', strokes: 3, need: allButOne(3),
    ok: (e, _i, x) => e.powerW >= x.base.powerW * 0.4 && e.powerW <= x.base.powerW * 0.6 && keepsRate(e, x),
    intent: (r) => ({ targetRate: r, pressure: 0.5 }),
    gauge: pressureGauge(50, false, 10),
  },
  full: {
    id: 'full', strokes: 3, need: allButOne(3),
    ok: (e, _i, x) => e.powerW >= x.base.powerW * 1.1 && keepsRate(e, x),
    intent: (r) => ({ targetRate: r, pressure: 1.2 }),
    gauge: pressureGauge(110, true),
  },
  upTwo: {
    id: 'upTwo', strokes: 2, need: () => 1,
    ok: (e, _i, x) => isOnTarget(Math.round(rateOfE(e)), Math.round(x.rateAtCall) + 2, x.tolerance + 0.5),
    intent: (r) => ({ targetRate: Math.round(r) + 2 }),
    gauge: (e, x) => ({ kind: 'rate', value: e ? Math.round(rateOfE(e)) : undefined, target: Math.round(x.rateAtCall) + 2, tolerance: x.tolerance + 0.5, closeBand: 1.5, span: 5 }),
  },
  downTwo: {
    id: 'downTwo', strokes: 2, need: () => 1,
    ok: (e, _i, x) => isOnTarget(Math.round(rateOfE(e)), Math.round(x.rateAtCall) - 2, x.tolerance + 0.5),
    intent: (r) => ({ targetRate: Math.round(r) - 2 }),
    gauge: (e, x) => ({ kind: 'rate', value: e ? Math.round(rateOfE(e)) : undefined, target: Math.round(x.rateAtCall) - 2, tolerance: x.tolerance + 0.5, closeBand: 1.5, span: 5 }),
  },
  glide: {
    id: 'glide', strokes: 3, need: allButOne(3),
    ok: (e, _i, x) => (strokeDistance(e) ?? 0) >= glideNormal(x) * 1.05 && keepsRate(e, x),
    intent: (r) => ({ targetRate: r, pressure: 1.3 }),
    gauge: (e, x) => {
      const d = e ? strokeDistance(e) : undefined;
      return { kind: 'distance', value: d ? pct(d, glideNormal(x)) : undefined, target: 105, tolerance: 0, closeBand: 4, span: 15, atLeast: true, label: '105%' };
    },
  },
  pause: {
    id: 'pause', strokes: 2, need: allButOne(2),
    ok: (e, _i, x) => e.recoveryTimeS >= normalRecoveryS(x.base) + PAUSE_S,
    intent: () => ({ targetRate: 20, pause: true }),
    // Seconds on the slide: at least your normal recovery plus the pause.
    gauge: (e, x) => {
      const target = Math.ceil((normalRecoveryS(x.base) + PAUSE_S) * 10) / 10;
      return { kind: 'pause', value: e && e.recoveryTimeS > 0 ? Math.round(e.recoveryTimeS * 10) / 10 : undefined, target, tolerance: 0, closeBand: 0.6, span: 2.5, atLeast: true, label: `${target.toFixed(1)} s` };
    },
  },
  twins: {
    id: 'twins', strokes: 3, need: () => 3,
    whole: (x) => {
      const spread = (vs: number[]) => (Math.max(...vs) - Math.min(...vs)) / (vs.reduce((a, b) => a + b, 0) / vs.length);
      const limit = twinsLimit(x.tolerance);
      const lengths = x.strokes.map((e) => e.driveLengthM ?? 0);
      return spread(x.strokes.map((e) => e.powerW)) <= limit && (lengths.some((l) => l <= 0) || spread(lengths) <= limit);
    },
    intent: (r) => ({ targetRate: r }),
    // Copy your first stroke: each stroke's power as % of stroke 1. Inside the green band on every
    // stroke keeps the spread under the limit.
    gauge: (e, x) => {
      const first = x.strokes[0];
      const half = Math.floor(twinsLimit(x.tolerance) * 100) / 2 - 0.5; // a little inside, as the needle is rounded
      if (!e || !first?.powerW) return { kind: 'pressure', value: undefined, target: 100, tolerance: half, closeBand: 6, span: 20, label: '= 1st' };
      // Length must match too (when the PM5 sends it): show whichever is further from stroke 1.
      const power = pct(e.powerW, first.powerW);
      const length = e.driveLengthM && first.driveLengthM ? pct(e.driveLengthM, first.driveLengthM) : 100;
      const value = Math.abs(length - 100) > Math.abs(power - 100) ? length : power;
      return { kind: 'pressure', value, target: 100, tolerance: half, closeBand: 6, span: 20, label: '= 1st' };
    },
  },
  snowball: {
    id: 'snowball', strokes: 4, need: () => 4,
    whole: (x) => x.strokes.every((e, i) => i === 0 || e.powerW > x.strokes[i - 1].powerW),
    intent: (r, done) => ({ targetRate: r, pressure: 1 + 0.12 * (done + 1) }),
    // Each stroke must beat the one before: the target is the stroke before the latest (your
    // normal power for the first stroke), so the needle shows whether the latest one did it.
    gauge: (e, x) => {
      const n = x.strokes.length;
      const prev = n >= 2 ? x.strokes[n - 2] : undefined;
      const target = prev ? pct(prev.powerW, x.base.powerW) + 1 : 100;
      return { kind: 'pressure', value: e ? pct(e.powerW, x.base.powerW) : undefined, target, tolerance: 0, closeBand: 10, span: 40, atLeast: true, label: prev ? `> ${target - 1}%` : '100%' };
    },
  },
  tree: {
    id: 'tree', strokes: TREE.length, need: (tol) => (tol < 1 ? TREE.length - 2 : TREE.length - 3), boss: true, // 6 of 8 on Hard, 5 of 8 otherwise
    ok: (e, i, x) => isOnTarget(Math.round(rateOfE(e)), TREE[i], x.tolerance + 0.5),
    intent: (_r, done) => ({ targetRate: TREE[Math.min(TREE.length - 1, done)] }),
    gauge: (e, x) => ({ kind: 'rate', value: e ? Math.round(rateOfE(e)) : undefined, target: TREE[Math.min(TREE.length - 1, x.strokes.length)], tolerance: x.tolerance + 0.5, closeBand: 1.5, span: 5 }),
  },
};

/** The order micro-games can come in (the boss always comes last). */
export const MICRO_POOL: MicroId[] = ['long', 'slide', 'quick', 'punch', 'light', 'full', 'upTwo', 'downTwo', 'glide', 'pause', 'twins', 'snowball'];

export type Verdict = 'pending' | 'pass' | 'fail';

/** Pass, fail or not decided yet, from the counted strokes so far. */
export function judgeMicro(def: MicroDef, x: MicroJudgeInput): Verdict {
  const n = x.strokes.length;
  if (def.whole) return n < def.strokes ? 'pending' : def.whole({ ...x, strokes: x.strokes.slice(0, def.strokes) }) ? 'pass' : 'fail';
  const need = def.need(x.tolerance);
  const good = x.strokes.slice(0, def.strokes).filter((e, i) => def.ok!(e, i, x)).length;
  if (good >= need) return 'pass';
  // Too many misses already: no way to pass any more.
  if (Math.min(n, def.strokes) - good > def.strokes - need) return 'fail';
  return n >= def.strokes ? 'fail' : 'pending';
}
