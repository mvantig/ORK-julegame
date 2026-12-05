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

/**
 * A whole game only compares with the very same game: same names on the slot, same difficulty, and the
 * same events in the same order with the same lengths and the same double-points rule (see gameBestId).
 * Older records used a looser key ("night:names:minutes:difficulty"); they stay in storage untouched,
 * they just no longer count as the bar for a different game.
 */
export function nightBestKey(names: string, difficulty: string, gameId: string): string {
  return `game:${clean(names)}:${difficulty}:${gameId}`;
}

/** The fingerprint of a played game: its events with their lengths, in order, and x2 if the last counted double. */
export function gameBestId(events: { id: string; length: string }[], double: boolean): string {
  return `${events.map((e) => `${e.id}/${e.length}`).join(',')}${double ? '|x2' : ''}`;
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
