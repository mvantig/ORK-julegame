// All tunable numbers in one place. Change these to adjust the feel of the game.

export const config = {
  /** Screen timings in seconds. */
  timing: {
    /** A gap this long between game clock ticks means the laptop froze or the window was hidden: treated as a pause. */
    stallMs: 5000,
    introS: 8,           // the objective card: about 2.5 s of transition, then time to read the rule
    introVoiceS: 1.4,
    introVoiceWaitS: 7,  // the card stays up at most this much longer while the voice finishes reading it    // the voice reads the card after the transition's big moment (sound effects are loud then)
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
    // Split Sniper window: a share of your own warm-up split, per difficulty (19 Dec 2026 club test: a fixed
    // ±1 s gave almost no hits at easy 2:40-3:45 splits; ±4% is about ±6 s at 2:40).
    splitSniper: { durationS: { short: 40, normal: 50, long: 60 }, settleS: 5, share: { easy: 0.06, normal: 0.04, hard: 0.02 } as Record<string, number> },
    // Freeze: easyShare = a stroke under this share of your own power just before the call counts as easing off;
    // stopCycles = no stroke for this many stroke cycles counts as stopping; settleS = how long everyone holds still after the
    // LAST freeze, so a stop at the very end can be seen (1.4 cycles at rate 20 is 4.2 s) (people sit still until "Row!").
    freeze: { count: { short: 2, normal: 3, long: 3 }, rowS: [6, 10], easyS: 4, rates: [20, 22, 24], easyShare: 0.5, stopCycles: 1.4, settleS: 5 },
    ghostRhythm: { durationS: { short: 40, normal: 50, long: 60 }, changeS: [10, 15], rates: [18, 26], graceS: 5, maxPoints: 1000 },
    chunkClub: {
      durationS: 90, strokesPerChunk: 10, strongShare: 1.15, techniqueRate: [18, 20], techniqueRatio: 2,
      pointsPerStroke: 30, steadyMax: 200, finishBonus: 200, correctMin: 6,
    },
    // ---- Step 2: more solo objectives ----
    /** Light / half / full pressure (share of your own warm-up power), blocks in random order at rate 22. */
    pressureLadder: { blockS: { short: 12, normal: 15, long: 20 }, blocks: 4, rate: 22, levels: { light: 0.5, half: 0.75, full: 1.05 }, settleS: 3 },
    /** Rate 20 with the recovery at least twice the drive. */
    ratioMaster: { durationS: { short: 30, normal: 45, long: 60 }, rate: 20, ratio: 2, ratioEasy: 1.8, settleS: 5 },
    /** Rate 20, each stroke further than your own normal (percent above normal per difficulty). */
    sleighGlide: { durationS: { short: 30, normal: 45, long: 60 }, rate: 20, morePct: { easy: 5, normal: 8, hard: 12 }, settleS: 5 },
    /** Hit a rate with the numbers hidden. */
    blindRate: { durationS: { short: 30, normal: 45, long: 60 }, targets: [22, 24, 26], settleS: 8 },
    /** "Up two in two!": a settle stretch, then a rate change every changeS seconds. */
    upTwo: { durationS: { short: 36, normal: 45, long: 63 }, baseS: 9, changeS: 9, startRates: [20, 22], min: 18, max: 28 },
    /** Set a split in the first setS seconds, then hold it. */
    holdTheLine: { durationS: { short: 45, normal: 60, long: 75 }, setS: 15 },
    /** Versus: the steadiest split wins. Spread (standard deviation) as a share of your split. */
    steadySleigh: { durationS: { short: 45, normal: 60, long: 75 }, settleS: 10, zeroAtShare: 0.04, steadyMax: 700, placePoints: [300, 200, 100, 0] },
    /** Quiz: answer by rowing the rate next to your answer. */
    quizRow: { questions: { short: 2, normal: 3, long: 4 }, answerS: 15, revealS: 3, rates: [18, 22, 26, 30], answerBand: 2, fastestBonus: 50 },
    /** Two sides pull a rope by following the call (rate, and at least `pressure` of your own power). */
    tugOfWar: { durationS: { short: 30, normal: 45, long: 60 }, rates: [22, 24, 26], changeS: 15, pressure: 1.0, winPoints: 400 },
    /** The crown goes to whoever is closest to the called rate; the call changes every changeS seconds. */
    kingOfTheHill: { durationS: { short: 30, normal: 45, long: 60 }, rates: [18, 20, 22, 24, 26, 28], changeS: [10, 15] },
    /** Settle at `rate`, then "Power ten!": 10 strokes at `pressure` or more of your own power. */
    powerTenPairs: { settleS: { short: 6, normal: 8, long: 12 }, pushS: 24, rate: 24, strokes: 10, pressure: 1.15 },
    /** Four blocks, each a bit stronger (share of your own power), at rate 24. The crew's snowball needs goalShare of strokes on target. */
    snowballSleigh: { blockS: { short: 12, normal: 15, long: 20 }, steps: [1.0, 1.05, 1.1, 1.15], rate: 24, goalShare: 0.6 },
    /** Row at rate 16 with a pause at hands away; the catch comes on a beat every beatS seconds. */
    pauseDrill: { durationS: { short: 36, normal: 45, long: 60 }, beatS: 3.75, firstBeatS: 4, pauseS: 1.2 },
    /** Micro Mayhem: one-word micro-games of a few strokes, then the boss. Each micro-game's fuse gives
     *  strokeS seconds per stroke (+ graceMs + slackS), shrinking by speedUp each time, down to minStrokeS
     *  (about rate 18). Times are real seconds (strokes take real time, also with ?fast=1). Points are worth
     *  150 a pass (+50 to the first, 300 for the boss, +100 each when a team micro all pass), then
     *  scaled so that the best possible run is 1000. */
    microMayhem: {
      durationS: { short: 60, normal: 75, long: 90 }, firstS: 2, strokeS: 4, minStrokeS: 3.3, slackS: 1.5, speedUp: 0.95,
      minWindowS: 8, flashS: 1.5,
      bossS: 25, graceMs: 800, passPoints: 150, firstBonus: 50, bossPoints: 300, teamBonus: 100, teamEvery: 4, snowflakes: 3,
    },
    // ---- Quick games: 1-minute events after the PM5's own games, every point counts on the leaderboard ----
    /**
     * Reindeer Derby: sleighs race in lanes. A sleigh's speed is your boat speed divided by your warm-up
     * speed, with the difference made `amp` times bigger (10% faster than your warm-up = 30% faster sleigh).
     * The course is `course` times what your warm-up speed covers, so Rudolph (always exactly 1.15) reaches
     * the flag on the whistle. Points: up to 500 for distance + up to 500 for your place.
     */
    reindeerDerby: { durationS: { short: 45, normal: 60, long: 75 }, amp: 3, course: 1.15, minSpeed: 0.2, maxSpeed: 2.5, sprintS: 10, beatPct: 105 },
    /**
     * Snowball Throw: every stroke throws a snowball at the target. The call is a share of your own
     * warm-up power (Soft / Normal / Big); spot on hits the bullseye. Rings scale with the difficulty:
     * bullseye ±(5 + 2.5 × rate tolerance)/2 % (Normal ±5 %), then 2× and 3.5× that. Points: the average
     * ring score per throw × 20 (all bullseyes = 1000).
     */
    snowballThrow: {
      durationS: { short: 45, normal: 60, long: 75 }, changeS: 15, settleS: 2.5, levels: [0.8, 1, 1.2],
      ring: [50, 25, 10], innerX: 2, outerX: 3.5, rate: 22, keep: 4,
    },
    /**
     * Elf Cookie Dash: the elf's height follows each stroke's power against your own warm-up
     * (under `low` = LOW, over `high` = HIGH). Cookies and coal come along every `gapS`; you see each one
     * `leadS` ahead. Points: (cookies − coal) / cookies on offer × 1000.
     */
    cookieDash: {
      durationS: { short: 45, normal: 60, long: 75 }, gapS: 3.2, leadS: 6, firstS: 4, low: 0.85, high: 1.15,
      coalChance: 0.45, coalFromS: 8, pressure: [0.7, 1, 1.32],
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
  /** Strokes needed to join in the lobby. */
  joinStrokes: 3,
  /** Team cup: seconds of everyone on target to fill it once (half the crew on target: twice as long). */
  teamCupFillS: 45,
  // Rowing in sync (rainbow background): all catches within this window, this many strokes in a row.
  syncWindowMs: 250,
  syncStrokes: 3,
  syncDeliveryMs: 1000, // PM5 strokes arrive after the drive, a bit later for some ergs than others
  syncHoldMs: 4000,     // the rainbow fades if no shared stroke comes for this long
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
  else if (sim && /^[5-8]$/.test(sim)) simSlots = Array.from({ length: Number(sim) }, (_, i) => i + 1); // ?sim=6: six bots
  else if (sim) simSlots = sim.split(',').map(Number).filter((n) => n >= 1 && n <= 8);
  return {
    simSlots,
    fast: q.get('fast') === '1',
    debug: q.get('debug') === '1',
  };
}
