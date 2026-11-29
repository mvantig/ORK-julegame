// All tunable numbers in one place. Change these to adjust the feel of the game.

export const config = {
  /** Screen timings in seconds. */
  timing: {
    introS: 5,
    countdownS: 3,
    resultS: 7,
    leaderboardS: 10,    // auto-advance if the coach does not press SPACE
    leaderboardShortS: 6, // in games of 10 minutes or less
    podiumStepS: 2.5,    // pause between revealing 3rd, 2nd and 1st
    podiumS: 12,         // time the planner keeps for the podium
    warmupShortS: 60,    // warm-up in games of 10 minutes or less
    warmupLongS: 120,    // warm-up in longer games (spec: 2 minutes)
    sleighS: 30,         // Sleigh break: easy rowing and pair swap
  },
  /**
   * Objective durations in seconds. Most objectives have three lengths (setting "Objective length").
   * Rate Ladder gives the length of each of its 4 steps; Freeze! the number of freezes.
   */
  rounds: {
    hitTheRate: { durationS: { short: 30, normal: 45, long: 60 }, targets: [18, 20, 22, 24, 26, 28], reactionZeroS: 15 },
    rateLadder: { stepS: { short: 12, normal: 15, long: 20 }, steps: [20, 22, 24, 26], reactionZeroS: 15 },
    splitSniper: { durationS: { short: 40, normal: 50, long: 60 }, settleS: 5, closeBandS: 1.5 },
    freeze: { count: { short: 2, normal: 3, long: 3 }, rowS: [6, 10], easyS: 4, rates: [20, 22, 24] },
    ghostRhythm: { durationS: { short: 40, normal: 50, long: 60 }, changeS: [10, 15], rates: [18, 26], graceS: 3, maxPoints: 1000 },
    chunkClub: {
      durationS: 90, strokesPerChunk: 10, strongShare: 1.15, techniqueRate: [18, 20], techniqueRatio: 2,
      pointsPerStroke: 30, steadyMax: 200, finishBonus: 200, correctMin: 6,
    },
  },
  /** Game length slider (minutes). */
  gameMinutes: { min: 5, max: 30, step: 5, default: 10 },
  /** Random sessions put a Sleigh break after this many objectives (0 = never). */
  sleighEvery: 3,
  /** Drag factor check in the lobby: warn when one erg is further than this from the others. */
  dragWarnSpread: 15,
  /** Tolerance band around the target rate, per difficulty (spm either side). */
  tolerance: { easy: 2, normal: 1, hard: 0.5 } as Record<string, number>,
  /** Extra band outside the tolerance that counts as "close" (amber). */
  closeBandSpm: 1.5,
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
