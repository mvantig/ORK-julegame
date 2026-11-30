// Fun podium titles (spec 5.4). Every player gets exactly one, and every title is positive.
// Titles are handed out in order: each goes to the best player who does not have one yet.

import type { Slot } from '../erg/types';
import type { RoundRecord } from './machine';

interface Candidate {
  key: string;
  /** Higher is better. Return null if this player does not qualify. */
  score: (slot: Slot) => number | null;
}

export function assignTitles(
  slots: Slot[],
  history: RoundRecord[],
  strokesTotal: Record<number, number>,
): Record<number, string> {
  const per = (slot: Slot) => history.map((h) => h.result.perSlot[slot]).filter(Boolean);

  // Best average points in one kind of objective (null if that objective was not played).
  const bestIn = (ids: string[]) => (s: Slot) =>
    avg(history.filter((h) => ids.includes(h.roundId)).map((h) => h.result.perSlot[s]?.points ?? 0));

  const candidates: Candidate[] = [
    { key: 'statue', score: bestIn(['freeze']) },
    { key: 'sniper', score: bestIn(['splitSniper']) },
    { key: 'ghost', score: bestIn(['ghostRhythm', 'ghostCrew']) },
    { key: 'chunk', score: bestIn(['chunkClub']) },
    { key: 'quiz', score: bestIn(['quizRow']) },
    { key: 'pressure', score: bestIn(['pressureLadder']) },
    { key: 'blind', score: bestIn(['blindRate']) },
    { key: 'tug', score: bestIn(['tugOfWar']) },
    { key: 'king', score: bestIn(['kingOfTheHill']) },
    { key: 'powerTen', score: bestIn(['powerTenPairs']) },
    { key: 'snowball', score: bestIn(['snowballSleigh']) },
    { key: 'pause', score: bestIn(['pauseDrill']) },
    { key: 'mayhem', score: bestIn(['microMayhem']) },
    { key: 'upTwo', score: bestIn(['upTwo']) },
    { key: 'ratio', score: bestIn(['ratioMaster']) },
    { key: 'glide', score: bestIn(['sleighGlide']) },
    { key: 'rateMaster', score: (s) => avg(history.filter((h) => ['hitTheRate', 'rateLadder', 'pairRate', 'pairLadder'].includes(h.roundId)).map((h) => h.result.perSlot[s]?.hitShare ?? 0)) },
    {
      key: 'starter',
      score: (s) => {
        const rs = per(s).map((r) => r.reactionS).filter((x): x is number => x !== null);
        return rs.length ? -avg(rs)! : null; // faster = better
      },
    },
    { key: 'steady', score: (s) => bestIn(['steadySleigh', 'holdTheLine'])(s) ?? per(s).filter((r) => r.hit).length },
    {
      key: 'comeback',
      score: (s) => {
        if (history.length < 2) return null;
        const jump = history[0].ranksAfter[s] - history[history.length - 1].ranksAfter[s];
        return jump > 0 ? jump : null;
      },
    },
    { key: 'jitter', score: (s) => strokesTotal[s] ?? 0 },
  ];

  const titles: Record<number, string> = {};
  for (const c of candidates) {
    let best: Slot | null = null;
    let bestScore = -Infinity;
    for (const s of slots) {
      if (titles[s]) continue;
      const v = c.score(s);
      if (v === null || !isFinite(v)) continue;
      if (v > bestScore) {
        best = s;
        bestScore = v;
      }
    }
    if (best !== null) titles[best] = c.key;
  }
  for (const s of slots) if (!titles[s]) titles[s] = 'sleighStar';
  return titles;
}

function avg(xs: number[]): number | null {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}
