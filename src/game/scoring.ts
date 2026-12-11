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

/** Everybody who rowed at least one stroke gets a minimum score. No strokes: no points at all. */
export function withParticipation(points: number, strokes: number): number {
  if (strokes <= 0) return 0;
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

// ---------- Keep rowing ----------

/** A stroke covers at most this much time before it: slower than rate 10 counts as stopping. */
export const ACTIVE_GAP_MS = 6000;
/** Share of the event you may rest without losing points (a breather, a slow start). */
export const ACTIVE_GRACE = 0.1;

/**
 * How much of the event so far this rower kept rowing, 0..1. Each stroke covers the time since the
 * one before (at most 6 s), so a steady rower scores 1 and someone who stops halfway about 0.55.
 * Points are multiplied by it: stopping never pays. Strokes are times in ms.
 */
export function activeFactor(strokeTimes: number[], startMs: number, nowMs: number): number {
  const elapsed = nowMs - startMs;
  if (elapsed <= ACTIVE_GAP_MS) return 1; // the first seconds: nobody can be judged yet
  let covered = 0;
  let prev = startMs;
  for (const t of strokeTimes) {
    if (t < startMs || t > nowMs) continue;
    covered += Math.min(ACTIVE_GAP_MS, t - prev);
    prev = t;
  }
  covered += Math.min(ACTIVE_GAP_MS, nowMs - prev); // still within reach of the last stroke
  return Math.max(0, Math.min(1, covered / (elapsed * (1 - ACTIVE_GRACE))));
}

// ---------- Freeze! ----------

/** Points for the 1st, 2nd, 3rd and 4th player to freeze (spec: 1000, 800, 600, 400). */
export const FREEZE_PLACE_POINTS = [1000, 800, 600, 400];
/** Place points with any number of players: 1000 for 1st down to 400 for last (4 players: as the spec). */
export function freezePlaceValue(place: number, players: number): number {
  const n = Math.max(4, players);
  return Math.round(1000 - (600 * (place - 1)) / (n - 1));
}
export const FREEZE_EARLY_PENALTY = 150;

/** Power below this counts as "easy": 30 W or 35% of the rower's own power, whichever is higher. */
export function freezeThresholdW(baselinePowerW: number): number {
  return Math.max(30, 0.35 * baselinePowerW);
}

/**
 * Rank the players who froze (by reaction time, fastest first) and give place points.
 * Players with reaction null did not freeze in time and get 0. scale = 1 / number of freezes.
 */
export function freezePlacePoints(reactions: Record<number, number | null>, scale = 1): Record<number, { place: number | null; points: number }> {
  const froze = Object.entries(reactions)
    .filter(([, r]) => r !== null)
    .sort((a, b) => (a[1] as number) - (b[1] as number) || Number(a[0]) - Number(b[0]));
  const out: Record<number, { place: number | null; points: number }> = {};
  for (const k of Object.keys(reactions)) out[Number(k)] = { place: null, points: 0 };
  froze.forEach(([slot]) => {
    const i = froze.findIndex(([, time]) => time === reactions[Number(slot)]);
    out[Number(slot)] = { place: i + 1, points: Math.round(freezePlaceValue(i + 1, Object.keys(reactions).length) * scale) };
  });
  return out;
}

// ---------- Split Sniper ----------

export const SNIPER_SHARE_POINTS = 800;
export const SNIPER_STREAK_LEN = 5;
export const SNIPER_STREAK_POINTS = 50;
export const SNIPER_STREAK_MAX = 200;

/** Share of strokes on target (up to 800) + 50 for every 5 in a row ("sniper streak", up to 200). */
export function sniperPoints(onTarget: boolean[]): { points: number; share: number; streaks: number } {
  if (!onTarget.length) return { points: 0, share: 0, streaks: 0 };
  let run = 0;
  let streaks = 0;
  for (const on of onTarget) {
    run = on ? run + 1 : 0;
    if (run === SNIPER_STREAK_LEN) {
      streaks++;
      run = 0;
    }
  }
  const share = onTarget.filter(Boolean).length / onTarget.length;
  const bonus = Math.min(SNIPER_STREAK_MAX, streaks * SNIPER_STREAK_POINTS);
  return { points: Math.round(SNIPER_SHARE_POINTS * share) + bonus, share, streaks };
}

// ---------- Consistency (Chunk Club "steady") ----------

export function stdDev(xs: number[]): number {
  if (xs.length < 2) return 0;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length);
}

/**
 * Points for a steady split: full points with no variation, 0 when the spread (standard deviation)
 * reaches zeroAtShare of the rower's own baseline split (default 4%, about 5 s at 2:10).
 */
export function steadyPoints(splits: number[], baselineSplit: number, max = 200, zeroAtShare = 0.04): number {
  if (splits.length < 2) return 0;
  const cv = stdDev(splits) / baselineSplit;
  return Math.round(max * Math.max(0, 1 - cv / zeroAtShare));
}

// ---------- Team and pairs ----------

/** Pairs: the better pair's members get this on top. */
export const PAIR_WIN_BONUS = 100;

/**
 * Team and pairs scoring. Each player keeps half of their own points and gets half of their group's
 * average on top, so working together never costs you and helping a beginner pays off.
 * Returns new points per slot and the group scores.
 */
export function groupScores(
  own: Record<number, number>,
  groups: { name: string; members: number[] }[],
  mode: 'team' | 'pairs',
): { points: Record<number, number>; team: Record<number, number>; groups: { name: string; members: number[]; points: number; won?: boolean }[] } {
  const points: Record<number, number> = { ...own };
  const team: Record<number, number> = {};
  const out: { name: string; members: number[]; points: number; won?: boolean }[] = groups.map((g) => {
    const avg = g.members.reduce((a, s) => a + (own[s] ?? 0), 0) / Math.max(1, g.members.length);
    return { name: g.name, members: g.members, points: Math.round(avg) };
  });
  const best = Math.max(...out.map((g) => g.points));
  for (const g of out) {
    if (mode === 'pairs' && out.length > 1 && g.points === best && out.filter((x) => x.points === best).length === 1) g.won = true;
    for (const s of g.members) {
      team[s] = Math.round(g.points / 2) + (g.won ? PAIR_WIN_BONUS : 0);
      points[s] = Math.round((own[s] ?? 0) / 2) + team[s];
    }
  }
  return { points, team, groups: out };
}

// ---------- Places ----------

/** Places (1 = best) from a totals table where equal totals share the place: 1, 1, 3. */
export function sharedPlaces(totals: Record<number, number>, slots: readonly number[]): Record<number, number> {
  const out: Record<number, number> = {};
  for (const s of slots) out[s] = 1 + slots.filter((o) => (totals[o] ?? 0) > (totals[s] ?? 0)).length;
  return out;
}
