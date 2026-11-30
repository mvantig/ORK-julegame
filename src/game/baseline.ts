// Warm-up baselines: each person's "normal" stroke, so objectives can compare people to themselves.
// Pure functions, unit tested.

import type { StrokeEvent } from '../erg/types';
import { splitFromWatts } from '../erg/physics';
import type { Baseline } from './types';

/** Used when someone has no warm-up strokes (warm-up skipped, or they joined late). */
export const DEFAULT_BASELINE: Baseline = {
  splitS500: 130, powerW: 160, rate: 20, driveLengthM: 1.4, strokeDistanceM: 10, peakForceLbf: 180, ratio: 2,
  measured: false,
};

/** The key a person's remembered warm-up is stored under: their name, ignoring case and spaces around it. */
export const baselineName = (name: string) => name.trim().toLowerCase();

/** Fewer strokes than this and we do not trust the numbers. */
export const MIN_BASELINE_STROKES = 3;

export function median(xs: number[]): number | undefined {
  const v = xs.filter((x) => isFinite(x) && x > 0).sort((a, b) => a - b);
  if (!v.length) return undefined;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/** Median of each value over the warm-up strokes. Missing values fall back to the defaults. */
export function computeBaseline(strokes: StrokeEvent[]): Baseline {
  if (strokes.length < MIN_BASELINE_STROKES) return { ...DEFAULT_BASELINE };
  const m = (f: (e: StrokeEvent) => number | undefined, fallback: number) =>
    median(strokes.map((e) => f(e) ?? NaN)) ?? fallback;
  const powerW = m((e) => e.powerW, DEFAULT_BASELINE.powerW);
  return {
    powerW,
    // Split from the same strokes; if pace is missing, work it out from the power.
    splitS500: m((e) => e.paceS500, splitFromWatts(powerW)),
    rate: m((e) => e.instRate, DEFAULT_BASELINE.rate),
    driveLengthM: m((e) => e.driveLengthM, DEFAULT_BASELINE.driveLengthM),
    strokeDistanceM: m((e) => e.strokeDistanceM, DEFAULT_BASELINE.strokeDistanceM),
    peakForceLbf: m((e) => e.peakForceLbf, DEFAULT_BASELINE.peakForceLbf),
    ratio: m((e) => (e.driveTimeS > 0 ? e.recoveryTimeS / e.driveTimeS : NaN), DEFAULT_BASELINE.ratio),
    measured: true,
  };
}

/** "Kari & Ola" → ["Kari", "Ola"]. One name → one person. A slot holds at most two people. */
export function personNames(names: string): string[] {
  const parts = names.split(/\s*(?:&|\+|\/|,| and )\s*/i).map((s) => s.trim()).filter(Boolean);
  return parts.length ? parts.slice(0, 2) : [names];
}

/** Key for one person's baseline: slot plus which of the pair (0 or 1). */
export const personKey = (slot: number, person: number) => `${slot}:${person}`;
