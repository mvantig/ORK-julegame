// Small helpers shared by the round types.
import { config } from '../../config';
import type { StrokeEvent } from '../../erg/types';
import type { Gauge, ObjectiveLength } from '../types';

/**
 * The rate we score and show for one stroke. We use our own per-stroke rate (60 / (drive + recovery)),
 * which reacts within one stroke; the monitor's averaged rate lags 2-3 strokes.
 * Rounded to whole strokes per minute, so what players see on screen is exactly what is scored.
 */
export const rateOf = (e: StrokeEvent) =>
  Math.round(config.scoreOnInstRate || e.monitorRate === undefined ? e.instRate : e.monitorRate);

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
