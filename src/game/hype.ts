// Between objectives: which transition plays, and one short motivating line for the next-objective card.
// Pure functions from the game's standings, so they are easy to test.

/** The animated transition before an objective. They take turns; the last objective gets its own. */
export type TransitionKind = 'sleigh' | 'snow' | 'gift' | 'stripes' | 'final';
const ROTATION: TransitionKind[] = ['sleigh', 'snow', 'gift', 'stripes'];

export function transitionFor(objectiveNumber: number, isLast: boolean): TransitionKind {
  if (isLast && objectiveNumber > 1) return 'final';
  return ROTATION[(objectiveNumber - 1) % ROTATION.length];
}

export interface HypeInput {
  objectiveNumber: number;          // 1-based
  isLast: boolean;
  players: { name: string; total: number; streak: number }[];
  /** Rowing alone: your best score on this objective so far (undefined = never played it). */
  soloBest?: number;
}

/** Hype lines in priority order: the first that applies is shown. Text comes from the strings file. */
export type Hype =
  | { kind: 'first' }
  | { kind: 'last'; gap: number | null }
  | { kind: 'close'; a: string; b: string; gap: number }
  | { kind: 'streak'; name: string; n: number }
  | { kind: 'chase'; leader: string; gap: number }
  | { kind: 'solo'; name: string }
  | { kind: 'beat'; name: string; best: number }
  | { kind: 'tip'; i: number };

/** A race this close (points between 1st and 2nd) counts as "neck and neck". */
export const CLOSE_GAP = 150;

export function hypeFor(h: HypeInput): Hype {
  const ps = [...h.players].sort((x, y) => y.total - x.total);
  // Alone on the erg: the rival is your own best on this objective.
  if (ps.length === 1 && h.soloBest !== undefined && h.soloBest > 0 && !h.isLast) return { kind: 'beat', name: ps[0].name, best: h.soloBest };
  if (h.objectiveNumber <= 1) return { kind: 'first' };
  if (h.isLast) return { kind: 'last', gap: ps.length > 1 ? ps[0].total - ps[1].total : null };
  if (ps.length === 1) return h.objectiveNumber % 2 ? { kind: 'solo', name: ps[0].name } : { kind: 'tip', i: h.objectiveNumber };
  const streaker = [...h.players].sort((x, y) => y.streak - x.streak)[0];
  // Mix it up: alternate the kind of line, so the same one does not come every time.
  const gap = ps[0].total - ps[1].total;
  const options: Hype[] = [];
  if (gap <= CLOSE_GAP) options.push({ kind: 'close', a: ps[0].name, b: ps[1].name, gap });
  if (streaker.streak >= 2) options.push({ kind: 'streak', name: streaker.name, n: streaker.streak });
  if (gap > CLOSE_GAP) options.push({ kind: 'chase', leader: ps[0].name, gap });
  options.push({ kind: 'tip', i: h.objectiveNumber });
  return options[h.objectiveNumber % options.length];
}
