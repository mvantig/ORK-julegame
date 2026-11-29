// All scoring rules, as small pure functions (no screen, no timers) so they are easy to test.
//
// Philosophy (spec section 3): reward FOLLOWING THE CALL, never raw power or distance.
// A beginner who reacts fast and holds the rate beats a strong rower who ignores the call.

export const MAX_REACTION_POINTS = 500;
export const MAX_HOLD_POINTS = 500;
export const PARTICIPATION_MIN = 50;
export const STREAK_STEP = 100;
export const STREAK_MAX = 300;

export type LaneStatus = 'on' | 'close' | 'off' | 'idle';

/** Is this rate inside the tolerance band around the target? */
export function isOnTarget(rate: number, target: number, tolerance: number): boolean {
  return Math.abs(rate - target) <= tolerance + 1e-9;
}

/** Green / amber / grey status for a lane. */
export function rateStatus(rate: number | undefined, target: number, tolerance: number, closeBand: number): LaneStatus {
  if (rate === undefined || !isFinite(rate) || rate <= 0) return 'idle';
  const d = Math.abs(rate - target);
  if (d <= tolerance + 1e-9) return 'on';
  if (d <= tolerance + closeBand) return 'close';
  return 'off';
}

/**
 * Reaction points: full 500 for an instant hit, falling in a straight line to 0 at zeroAtS seconds.
 * null (never hit) gives 0.
 */
export function reactionPoints(reactionS: number | null, zeroAtS = 15, max = MAX_REACTION_POINTS): number {
  if (reactionS === null || reactionS < 0) return reactionS === null ? 0 : max;
  if (reactionS >= zeroAtS) return 0;
  return Math.round(max * (1 - reactionS / zeroAtS));
}

/** Hold points: share (0..1) of strokes that stayed on target, times 500. */
export function holdPoints(share: number, max = MAX_HOLD_POINTS): number {
  return Math.round(max * Math.max(0, Math.min(1, share)));
}

/**
 * Streak bonus for consecutive "hits": the 2nd hit in a row gives +100, the 3rd +200, then +300 max.
 * streak = number of hits in a row INCLUDING this round.
 */
export function streakBonus(streak: number): number {
  if (streak < 2) return 0;
  return Math.min(STREAK_MAX, STREAK_STEP * (streak - 1));
}

/** Everybody who rowed at least one stroke gets a minimum score. */
export function withParticipation(points: number, strokes: number): number {
  if (strokes <= 0) return Math.max(0, points);
  return Math.max(PARTICIPATION_MIN, points);
}

/** Result of scoring one "hit the rate" stretch (also reused by Rate Ladder steps later). */
export interface RateStretchScore {
  reactionS: number | null; // seconds from GO to first stroke on target
  firstHitT: number | null; // time of that stroke (ms)
  holdShare: number;        // share of strokes after the first hit that were on target
  strokes: number;
  points: number;           // reaction + hold, before participation and streak
  hit: boolean;             // counts towards a streak
}

/**
 * Score a list of strokes (time + rate) against one target.
 * Reaction = time of the first stroke within tolerance. Hold = share of the strokes after that one
 * that were within tolerance. scale lets Rate Ladder give each step a part of the 1000 points.
 */
export function scoreRateStretch(
  strokes: { t: number; rate: number }[],
  goMs: number,
  target: number,
  tolerance: number,
  zeroAtS = 15,
  scale = 1,
): RateStretchScore {
  const firstHit = strokes.findIndex((s) => s.t >= goMs && isOnTarget(s.rate, target, tolerance));
  if (firstHit < 0) {
    return { reactionS: null, firstHitT: null, holdShare: 0, strokes: strokes.length, points: 0, hit: false };
  }
  const reactionS = Math.max(0, (strokes[firstHit].t - goMs) / 1000);
  const after = strokes.slice(firstHit + 1);
  const holdShare = after.length ? after.filter((s) => isOnTarget(s.rate, target, tolerance)).length / after.length : 0;
  const points = Math.round((reactionPoints(reactionS, zeroAtS) + holdPoints(holdShare)) * scale);
  return { reactionS, firstHitT: strokes[firstHit].t, holdShare, strokes: strokes.length, points, hit: holdShare >= 0.5 };
}

/**
 * Points shown live during a round, so the meter fills up as people score.
 * Reaction points appear the moment you hit the target; hold points grow over the rest of the
 * round in proportion to time and to how well you held. At the end it equals the final score.
 */
export function livePoints(sc: RateStretchScore, nowMs: number, endMs: number, zeroAtS = 15, scale = 1): number {
  if (sc.reactionS === null || sc.firstHitT === null) return 0;
  const span = Math.max(1, endMs - sc.firstHitT);
  const progress = Math.max(0, Math.min(1, (nowMs - sc.firstHitT) / span));
  const held = sc.strokes > 0 ? holdPoints(sc.holdShare) : 0;
  return Math.round((reactionPoints(sc.reactionS, zeroAtS) + held * progress) * scale);
}
