// Small helpers shared by the round types.
import type { StrokeEvent } from '../../erg/types';
import type { Gauge, ObjectiveLength, RoundContext } from '../types';

/**
 * Which rate the game shows and scores (setting "Stroke rate"):
 * - 'pm5' (default): the rate the PM5 shows on its own screen, so the game always matches the monitor.
 *   It is the monitor's smoothed rate, so it follows a change 2-3 strokes later.
 * - 'instant': our own rate from each single stroke (60 / (drive + recovery)), which reacts at once.
 */
export type RateSource = 'pm5' | 'instant';
let rateSource: RateSource = 'pm5';
export const setRateSource = (s: RateSource) => { rateSource = s; };
export const getRateSource = () => rateSource;

/**
 * The rate we score and show for one stroke, rounded to whole strokes per minute, so what players
 * see on screen is exactly what is scored. Without a monitor rate (e.g. a stroke before the first
 * status packet) the stroke's own rate is used.
 */
export const rateOf = (e: StrokeEvent) =>
  Math.round(rateSource === 'instant' || !e.monitorRate ? e.instRate : e.monitorRate);

/** A lane goes idle if no stroke for 5 s. */
export const isFresh = (last: StrokeEvent | undefined, nowMs: number): last is StrokeEvent =>
  !!last && nowMs - last.t < 5000;

export function rateGauge(value: number | undefined, target: number, tolerance: number, closeBand: number, label?: string): Gauge {
  return { kind: 'rate', value, target, tolerance, closeBand, span: 5, label };
}

/** Pick the duration for an objective length from a {short, normal, long} table. */
export const lengthS = (table: Record<ObjectiveLength, number>, length: ObjectiveLength) => table[length] ?? table.normal;

/** Fisher-Yates shuffle with the game's random numbers (so tests are repeatable). */
export function shuffle<T>(xs: T[], rng: () => number): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** 0 at GO, 1 at the end of the round: live points grow with it and equal the final score at the end. */
export const progressOf = (ctx: RoundContext, nowMs: number) =>
  Math.max(0, Math.min(1, (nowMs - ctx.startMs) / (ctx.durationS * 1000)));

/** Strokes in a row at the end of a list of on/off strokes. */
export const runAtEnd = (on: boolean[]) => {
  let run = 0;
  for (const x of on) run = x ? run + 1 : 0;
  return run;
};

/** Distance of one stroke: the PM5's own value, or worked out from the split and the stroke time. */
export function strokeDistance(e: StrokeEvent): number | undefined {
  if (e.strokeDistanceM && e.strokeDistanceM > 0) return e.strokeDistanceM;
  const cycle = e.driveTimeS + e.recoveryTimeS;
  return e.paceS500 && cycle > 0 ? (500 / e.paceS500) * cycle : undefined;
}

/** The rate band a technique objective allows around its rate: ±3 on Easy, ±2 Normal, ±1.5 Hard. */
export const techniqueBand = (ctx: RoundContext, rate: number): [number, number] => {
  const w = ctx.tolerance + 1;
  return [rate - w, rate + w];
};

/** Difficulty name from the rate tolerance (2 = easy, 1 = normal, 0.5 = hard). */
export const difficultyOf = (ctx: RoundContext): 'easy' | 'normal' | 'hard' =>
  ctx.tolerance >= 2 ? 'easy' : ctx.tolerance >= 1 ? 'normal' : 'hard';
