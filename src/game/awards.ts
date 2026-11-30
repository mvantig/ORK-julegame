// Fun awards on the result screen ("Fastest off the mark: Kari, 0.3 s"), like bonus stars in party games:
// they give people who did not win the objective something to cheer about. Up to 2 per objective,
// each to a different person, only in a group (alone, the personal best is the reward).
import type { RoundResult } from './types';
import { t } from '../i18n';

export interface Award {
  slot: number;
  icon: string;
  title: string;
  /** e.g. "0.3 s", "92%", "up 2 places" */
  detail: string;
}

export interface AwardInput {
  roundId: string;
  result: RoundResult;
  rowers: Record<number, string>;
  ranksBefore: Record<number, number>;
  ranksAfter: Record<number, number>;
  slots: number[];
}

/** Rounds where "reaction" means something else (Freeze: stopping), so no fastest-hit award. */
const NO_REACTION_AWARD = new Set(['freeze']);

export function roundAwards(x: AwardInput): Award[] {
  if (x.slots.length < 2) return [];
  const per = (s: number) => x.result.perSlot[s];
  const candidates: Award[] = [];

  // Fastest to hit the call.
  if (!NO_REACTION_AWARD.has(x.roundId)) {
    const fast = x.slots
      .filter((s) => per(s)?.reactionS !== null && per(s)?.reactionS !== undefined)
      .sort((a, b) => per(a)!.reactionS! - per(b)!.reactionS!)[0];
    if (fast !== undefined) {
      candidates.push({ slot: fast, icon: '⚡', title: t.awards.fastest, detail: `${per(fast)!.reactionS!.toFixed(1)} s` });
    }
  }

  // Biggest climber in the standings (2 places or more).
  const climb = (s: number) => (x.ranksBefore[s] ?? 0) - (x.ranksAfter[s] ?? 0);
  const climber = [...x.slots].sort((a, b) => climb(b) - climb(a))[0];
  if (climber !== undefined && climb(climber) >= 2) {
    candidates.push({ slot: climber, icon: '🚀', title: t.awards.climber, detail: t.awards.places(climb(climber)) });
  }

  // Most strokes on target (at least 60%).
  const steady = [...x.slots].filter((s) => per(s)).sort((a, b) => per(b)!.hitShare - per(a)!.hitShare)[0];
  if (steady !== undefined && per(steady)!.hitShare >= 0.6) {
    candidates.push({ slot: steady, icon: '🎯', title: t.awards.steady, detail: `${Math.round(per(steady)!.hitShare * 100)}%` });
  }

  // Hardest worker: the most strokes (only when it stands out by 2 or more).
  const strokes = [...x.slots].filter((s) => per(s)).sort((a, b) => per(b)!.strokes - per(a)!.strokes);
  if (strokes.length >= 2 && per(strokes[0])!.strokes - per(strokes[1])!.strokes >= 2) {
    candidates.push({ slot: strokes[0], icon: '💪', title: t.awards.workhorse, detail: t.awards.strokes(per(strokes[0])!.strokes) });
  }

  // Two awards at most, to two different people.
  const out: Award[] = [];
  for (const a of candidates) {
    if (out.length >= 2) break;
    if (out.some((o) => o.slot === a.slot)) continue;
    out.push(a);
  }
  return out;
}
