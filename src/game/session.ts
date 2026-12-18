// The session builder: turns the settings (game length in minutes, random or a fixed list) into the
// playlist of objectives and Sleigh breaks. Pure functions, unit tested.
//
// Time budget for one objective: intro 5 s + countdown 3 s + the objective + result 7 s
// (+ leaderboard, which short games only show after every second objective).

import { config } from '../config';
import type { Slot } from '../erg/types';
import { createRound, objective, OBJECTIVES, type ObjectiveEntry } from './rounds';
import type { ObjectiveLength, ScoreMode } from './types';

export type PlanItem =
  | {
      kind: 'objective'; id: string; groups?: Slot[][]; leaderboard: boolean;
      /** Own length from a built session (otherwise the game's event length). */
      length?: ObjectiveLength;
      /** The event that was picked, when too few ergs meant playing its solo version instead. */
      swappedFrom?: string;
    }
  | { kind: 'sleigh' };

/** Ready-made 10-minute sessions (7 objectives and one Sleigh break each). */
export const READY_SESSIONS: Record<string, string[]> = {
  // First-timers: one clear target per event, a team event so nobody is singled out, Freeze! to finish.
  beginner: ['hitTheRate', 'snowballThrow', 'ghostCrew', 'sleigh', 'sleighGlide', 'pairRate', 'freeze'],
  christmasMix: ['hitTheRate', 'freeze', 'ghostRhythm', 'sleigh', 'rateLadder', 'pairRate', 'splitSniper', 'ghostCrew'],
  crewNight: ['ghostCrew', 'pairRate', 'hitTheRate', 'sleigh', 'pairLadder', 'freeze', 'ghostCrew'],
  techniqueToolbox: ['hitTheRate', 'splitSniper', 'chunkClub', 'sleigh', 'rateLadder', 'ghostRhythm', 'splitSniper'],
  coxCalls: ['upTwo', 'pressureLadder', 'quizRow', 'sleigh', 'ratioMaster', 'blindRate', 'steadySleigh'],
  headToHead: ['kingOfTheHill', 'pauseDrill', 'powerTenPairs', 'upTwo', 'sleigh', 'snowballSleigh', 'hitTheRate', 'tugOfWar'],
  arcadeNight: ['snowballThrow', 'hitTheRate', 'cookieDash', 'sleigh', 'freeze', 'snowballThrow', 'reindeerDerby'],
};

/** Played instead when there are too few players for a team, pairs or versus objective. */
const SOLO_FALLBACK: Record<string, string> = {
  pairRate: 'hitTheRate', pairLadder: 'rateLadder', ghostCrew: 'ghostRhythm', freeze: 'hitTheRate',
  steadySleigh: 'splitSniper',
  tugOfWar: 'hitTheRate', kingOfTheHill: 'upTwo', powerTenPairs: 'pressureLadder', snowballSleigh: 'pressureLadder',
  pauseDrill: 'ghostRhythm',
};

const LENGTHS: ObjectiveLength[] = ['short', 'normal', 'long'];

/**
 * One entry of a built session: an event id, optionally with its own length ("hitTheRate:long"),
 * or 'sleigh'. Plain ids (older saved sessions) use the game's event length.
 */
export function parseItem(item: string): { id: string; length?: ObjectiveLength } {
  const [id, len] = item.split(':');
  return LENGTHS.includes(len as ObjectiveLength) ? { id, length: len as ObjectiveLength } : { id };
}
export const itemKey = (id: string, length?: ObjectiveLength) => (length && id !== 'sleigh' ? `${id}:${length}` : id);

export const isShortGame = (minutes: number) => minutes <= 10;
export const warmupS = (minutes: number) => (isShortGame(minutes) ? config.timing.warmupShortS : config.timing.warmupLongS);
export const leaderboardS = (minutes: number) => (isShortGame(minutes) ? config.timing.leaderboardShortS : config.timing.leaderboardS);

/** Seconds one objective takes, including the screens around it. */
export function objectiveBlockS(id: string, length: ObjectiveLength, showLeaderboard: boolean, minutes: number): number {
  const tm = config.timing;
  return tm.introS + tm.countdownS + createRound(id, length).durationS + tm.resultS + (showLeaderboard ? leaderboardS(minutes) : 0);
}

/** Total seconds of a playlist, from the warm-up to the end of the podium. */
export function planSeconds(items: PlanItem[], length: ObjectiveLength, minutes: number): number {
  let s = warmupS(minutes) + config.timing.podiumS;
  // After the last event the game goes straight to the podium (no leaderboard: keeps the winner a surprise).
  const lastEvent = items.map((it) => it.kind).lastIndexOf('objective');
  items.forEach((it, i) => {
    s += it.kind === 'sleigh' ? config.timing.sleighS : objectiveBlockS(it.id, it.length ?? length, it.leaderboard && i !== lastEvent, minutes);
  });
  return s;
}

const usable = (e: ObjectiveEntry, players: number) => players >= e.minPlayers;

/** Swap objectives that need more players for their solo version. */
export function fitToPlayers(id: string, players: number): string {
  let cur = id;
  for (let i = 0; i < 3; i++) {
    const e = objective(cur);
    if (!e || usable(e, players)) return e ? cur : 'hitTheRate';
    cur = SOLO_FALLBACK[cur] ?? 'hitTheRate';
  }
  return cur;
}

/**
 * Split players into pairs. An odd number gives one group of 3 (fair, because a group scores its
 * average). Partners are shuffled, and a new pairing is tried a few times so it differs from the last.
 */
export function makePairs(slots: Slot[], rng: () => number, avoid?: Slot[][]): Slot[][] {
  const key = (g: Slot[][]) => JSON.stringify(g.map((x) => [...x].sort((a, b) => a - b)).sort((a, b) => a[0] - b[0]));
  let groups: Slot[][] = [];
  for (let attempt = 0; attempt < 6; attempt++) {
    const s = [...slots];
    for (let i = s.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [s[i], s[j]] = [s[j], s[i]];
    }
    groups = [];
    for (let i = 0; i + 1 < s.length; i += 2) groups.push([s[i], s[i + 1]]);
    if (s.length % 2) groups[groups.length - 1].push(s[s.length - 1]);
    if (!avoid || key(groups) !== key(avoid)) break;
  }
  return groups;
}

/**
 * Who plays with whom. Team objectives: everybody together. Pairs and two-sided objectives: with 4
 * players a different pairing each time (12|34, 13|24, 14|23); with 5 to 8, shuffled pairs (plus one 3 if odd).
 */
export function assignGroups(items: PlanItem[], slots: Slot[], rng: () => number): PlanItem[] {
  let pairing = Math.floor(rng() * 3);
  let last: Slot[][] | undefined;
  return items.map((it) => {
    if (it.kind !== 'objective') return it;
    const mode = objective(it.id)?.mode;
    if (mode === 'team') return { ...it, groups: [[...slots]] };
    // With 4 players, pairs AND two-sided objectives (Tug of War) rotate partners: three in a row
    // means everyone has rowed once with each of the other three.
    if ((mode === 'pairs' || objective(it.id)?.sides) && slots.length === 4) {
      const [a, b, c, d] = slots;
      const options: Slot[][][] = [[[a, b], [c, d]], [[a, c], [b, d]], [[a, d], [b, c]]];
      const groups = options[pairing % 3];
      pairing++;
      return { ...it, groups };
    }
    if (objective(it.id)?.sides && slots.length >= 2) {
      // Two sides, shuffled each time; with an odd number one side has one more rower.
      const s = makePairs(slots, rng).flat();
      const half = Math.ceil(s.length / 2);
      return { ...it, groups: [s.slice(0, half), s.slice(half)] };
    }
    if (mode === 'pairs' && slots.length > 4) {
      last = makePairs(slots, rng, last);
      return { ...it, groups: last };
    }
    return it;
  });
}

/**
 * Short games show the full leaderboard only after every second objective. The last objective is
 * always followed by the leaderboard (the game shows it before the podium), so the time estimate counts it.
 */
function setLeaderboards(items: PlanItem[], minutes: number): PlanItem[] {
  const total = items.filter((i) => i.kind === 'objective').length;
  let n = 0;
  return items.map((it) => {
    if (it.kind !== 'objective') return it;
    n++;
    const last = n === total;
    const show = last || !isShortGame(minutes) || n % 2 === 0;
    return { ...it, leaderboard: show };
  });
}

/** A fixed list ("My session" or a ready-made one): check it fits the players, set leaderboards and groups. */
export function planFixed(list: string[], opts: { players: Slot[]; minutes: number; rng: () => number }): PlanItem[] {
  const items: PlanItem[] = list
    .map((entry): PlanItem => {
      const { id, length } = parseItem(entry);
      if (id === 'sleigh') return { kind: 'sleigh' };
      const played = fitToPlayers(id, opts.players.length);
      return { kind: 'objective', id: played, leaderboard: true, ...(length ? { length } : {}), ...(played !== id ? { swappedFrom: id } : {}) };
    })
    // No break at the very start or end, and never two in a row.
    .filter((it, i, a) => it.kind === 'objective' || (i > 0 && i < a.length - 1 && a[i - 1].kind !== 'sleigh'));
  return assignGroups(setLeaderboards(items, opts.minutes), opts.players, opts.rng);
}

/** Does a built list hold at least one event (not only Sleigh breaks)? A game needs one to start. */
export function hasEvent(list: string[]): boolean {
  return list.some((entry) => parseItem(entry).id !== 'sleigh');
}

export interface RandomOptions {
  minutes: number;
  length: ObjectiveLength;
  pool: string[];          // objectives the coach allows
  players: Slot[];
  sleighEvery: number;     // 0 = no breaks
  rng: () => number;
}

/**
 * A random session that fills the game length and still feels well paced:
 *  - never the same objective twice in a row,
 *  - alternate harder and easier objectives (effort labels),
 *  - no more than 2 objectives of the same scoring mode in a row,
 *  - a Sleigh break after every few objectives (so pairs can swap),
 *  - games of 10 minutes or more get at least one Team and one Versus objective,
 *  - a party objective last if there is one.
 */
export function planRandom(o: RandomOptions): PlanItem[] {
  const n = o.players.length;
  let pool = OBJECTIVES.filter((e) => o.pool.includes(e.id) && usable(e, n));
  if (!pool.length) pool = OBJECTIVES.filter((e) => e.id === 'hitTheRate');
  const budget = o.minutes * 60 - warmupS(o.minutes) - config.timing.podiumS;
  // Average leaderboard share: short games show it every second objective.
  const lbShare = isShortGame(o.minutes) ? 0.5 : 1;
  const block = (id: string) => objectiveBlockS(id, o.length, false, o.minutes) + lbShare * leaderboardS(o.minutes);

  const chosen: ObjectiveEntry[] = [];
  const used = new Map<string, number>();
  // Pick the next objective among those that still fit in the time left (null = none fits).
  const pick = (left: number): ObjectiveEntry | null => {
    const fits = pool.filter((e) => block(e.id) <= left);
    if (!fits.length) return null;
    const prev = chosen[chosen.length - 1];
    const prev2 = chosen[chosen.length - 2];
    const rules: ((e: ObjectiveEntry) => boolean)[] = [
      (e) => !prev || e.id !== prev.id,
      (e) => !prev || !prev2 || !(prev.mode === e.mode && prev2.mode === e.mode),
      (e) => !prev || !(prev.pack === 'quick' && e.pack === 'quick'),
      (e) => !prev || e.effort !== prev.effort,
    ];
    // Use all rules; if nothing fits, drop the last rule, and so on. "Not twice in a row" always holds.
    for (let k = rules.length; k >= 1; k--) {
      const ok = fits.filter((e) => rules.slice(0, k).every((r) => r(e)));
      if (ok.length) {
        // Prefer objectives we have not played yet in this game.
        const weights = ok.map((e) => 1 / (1 + 2 * (used.get(e.id) ?? 0)));
        let x = o.rng() * weights.reduce((a, b) => a + b, 0);
        for (let i = 0; i < ok.length; i++) if ((x -= weights[i]) <= 0) return ok[i];
        return ok[ok.length - 1];
      }
    }
    return null;
  };

  let time = 0;
  for (let guard = 0; guard < 60; guard++) {
    // Allow ending up to 30 s over (better than a minute early); the first objective is always played.
    const e = pick(chosen.length ? budget + 30 - time : Infinity);
    if (!e) break;
    const need = block(e.id);
    chosen.push(e);
    used.set(e.id, (used.get(e.id) ?? 0) + 1);
    time += need;
    if (o.sleighEvery > 0 && chosen.length % o.sleighEvery === 0) time += config.timing.sleighS;
  }

  ensureModes(chosen, pool, o.minutes, o.length);
  partyLast(chosen, pool);

  // Sleigh breaks after every few objectives (not after the last one).
  const items: PlanItem[] = [];
  chosen.forEach((e, i) => {
    items.push({ kind: 'objective', id: e.id, leaderboard: true });
    if (o.sleighEvery > 0 && (i + 1) % o.sleighEvery === 0 && i < chosen.length - 1) items.push({ kind: 'sleigh' });
  });
  return assignGroups(setLeaderboards(items, o.minutes), o.players, o.rng);
}

/** The pacing rules that must still hold after moving objectives around. */
function paced(chosen: ObjectiveEntry[]): boolean {
  for (let i = 1; i < chosen.length; i++) {
    if (chosen[i].id === chosen[i - 1].id) return false;
    if (i >= 2 && chosen[i].mode === chosen[i - 1].mode && chosen[i].mode === chosen[i - 2].mode) return false;
  }
  return true;
}

/** Games of 10 minutes or more get at least one Team and one Versus objective, if allowed. */
function ensureModes(chosen: ObjectiveEntry[], pool: ObjectiveEntry[], minutes: number, length: ObjectiveLength) {
  if (minutes < 10) return;
  for (const mode of ['team', 'versus'] as ScoreMode[]) {
    if (chosen.some((e) => e.mode === mode)) continue;
    // Shortest first, so the swap keeps the game on time.
    const secs = (e: ObjectiveEntry) => createRound(e.id, length).durationS;
    const options = pool.filter((e) => e.mode === mode).sort((a, b) => secs(a) - secs(b));
    if (!options.length) continue;
    // Replace a solo objective whose neighbours are different objectives.
    let done = false;
    for (let i = chosen.length - 1; i >= 0 && !done; i--) {
      if (chosen[i].mode !== 'solo' || chosen.filter((e) => e.mode === 'solo').length < 2) continue;
      for (const cand of options) {
        const old = chosen[i];
        chosen[i] = cand;
        if (paced(chosen)) { done = true; break; }
        chosen[i] = old;
      }
    }
  }
}

/** End on a party objective when there is one in the plan or the pool. */
function partyLast(chosen: ObjectiveEntry[], pool: ObjectiveEntry[]) {
  const n = chosen.length;
  if (n < 2 || chosen[n - 1].party) return;
  const idx = chosen.map((e, i) => (e.party ? i : -1)).filter((i) => i >= 0).pop();
  if (idx !== undefined && idx >= 0) {
    // Move it to the end, if the pacing rules still hold.
    const [e] = chosen.splice(idx, 1);
    chosen.push(e);
    if (!paced(chosen)) {
      chosen.pop();
      chosen.splice(idx, 0, e);
    }
    return;
  }
  // Replace the last objective with a party one, unless it is the game's only Team or Versus objective.
  const last = chosen[n - 1];
  if (last.mode !== 'solo' && chosen.filter((e) => e.mode === last.mode).length === 1) return;
  for (const p of pool.filter((e) => e.party)) {
    const old = chosen[n - 1];
    chosen[n - 1] = p;
    if (paced(chosen)) return;
    chosen[n - 1] = old;
  }
}
