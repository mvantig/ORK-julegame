// Concept2's published relationship between power and pace:
//   watts = 2.80 / (pace per metre)^3, where pace per metre = split / 500.
// Used by the simulator to make split and power consistent with each other.

export function wattsFromSplit(splitS500: number): number {
  const p = splitS500 / 500;
  return 2.8 / (p * p * p);
}

export function splitFromWatts(watts: number): number {
  return 500 * Math.cbrt(2.8 / Math.max(1, watts));
}

/** Format seconds per 500 m as m:ss.s (e.g. 125.3 -> "2:05.3"). */
export function formatSplit(s?: number): string {
  if (!s || !isFinite(s) || s <= 0 || s > 600) return '–:––';
  const m = Math.floor(s / 60);
  const rest = s - m * 60;
  return `${m}:${rest.toFixed(1).padStart(4, '0')}`;
}
