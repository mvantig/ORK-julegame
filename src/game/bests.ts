// Personal bests: the highest score each person has had on each objective (and for a whole game),
// remembered between games. Most fun when rowing alone ("beat your best"), shown for everyone.
// Pure functions: the browser storage lives in ui/storage.ts.

export type Bests = Record<string, number>;

/** What a score means against the best before it. prev = undefined: the first time on this one. */
export interface BestCheck {
  prev?: number;
  isNew: boolean;
}

/**
 * Scores only compare fairly on the same objective, length and difficulty. Names are matched
 * without case or extra spaces, so "Kari" and "kari " are the same person.
 */
export function objectiveBestKey(name: string, objectiveId: string, length: string, difficulty: string): string {
  return `obj:${clean(name)}:${objectiveId}:${length}:${difficulty}`;
}

/** A whole game: same names on the slot, same game length and same difficulty. */
export function nightBestKey(names: string, minutes: number, difficulty: string): string {
  return `night:${clean(names)}:${minutes}:${difficulty}`;
}

const clean = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

/**
 * Check a score against the stored best and remember it if it is higher. A new best only counts when
 * there was one to beat and the score is above 0 (the very first time just sets the bar).
 */
export function checkBest(bests: Bests, key: string, score: number): BestCheck {
  const prev = bests[key];
  if (prev === undefined || score > prev) bests[key] = score;
  return { prev, isNew: prev !== undefined && score > prev };
}
