// All tunable numbers in one place. Change these to adjust the feel of the game.

export const config = {
  /** Screen timings in seconds. */
  timing: {
    introS: 5,
    countdownS: 3,
    resultS: 7,
    leaderboardS: 12,    // auto-advance if the coach does not press SPACE
    podiumStepS: 2.5,    // pause between revealing 3rd, 2nd and 1st
  },
  /** Round durations in seconds (default values from the spec). */
  rounds: {
    hitTheRate: { durationS: 45, targets: [18, 20, 22, 24, 26, 28], reactionZeroS: 15 },
  },
  /** Tolerance band around the target rate, per difficulty (spm either side). */
  tolerance: { easy: 2, normal: 1, hard: 0.5 } as Record<string, number>,
  /** Extra band outside the tolerance that counts as "close" (amber). */
  closeBandSpm: 1.5,
  /** Number of rounds per game length (milestone 1 only has Hit the Rate). */
  lengths: { quick: 3, session: 6, long: 9 } as Record<string, number>,
  /** Score on our own per-stroke rate (reacts within one stroke) rather than the monitor's averaged rate. */
  scoreOnInstRate: true,
  /** Show the monitor's averaged rate in the lanes (steadier to read) instead of instRate. */
  showMonitorRate: false,
  /** Strokes needed to join in the lobby. */
  joinStrokes: 3,
  /** Rounds are this many times shorter with ?fast=1. */
  fastFactor: 3,
};

/** Switches read from the address bar, e.g. http://127.0.0.1:5173/?sim=all&fast=1 */
export interface UrlFlags {
  simSlots: number[];   // slots that start as bots
  fast: boolean;
  debug: boolean;
}

export function parseUrlFlags(search: string): UrlFlags {
  const q = new URLSearchParams(search);
  const sim = q.get('sim');
  let simSlots: number[] = [];
  if (sim === 'all') simSlots = [1, 2, 3, 4];
  else if (sim) simSlots = sim.split(',').map(Number).filter((n) => n >= 1 && n <= 4);
  return {
    simSlots,
    fast: q.get('fast') === '1',
    debug: q.get('debug') === '1',
  };
}
