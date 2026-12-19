// Headless replay: feed a recorded session's inputs into a fresh game and get the game back.
// Used by the self-check (does the rebuilt game match what was recorded?) and, in phase 2, by the
// ErgLab replay screen. Only inputs drive the replay; outputs are there to compare against.

import { config } from '../config';
import { GameMachine } from '../game/machine';
import { seededRng } from '../game/rng';
import type { Baseline, Effect } from '../game/types';
import type { Entry, ErgLabHeader } from './types';

export interface ReplayResult {
  game: GameMachine;
  effects: Effect[];
  /** Rounds and totals the replay produced, next to the recorded ones. */
  check: { ok: boolean; rounds: number; firstDifference?: string };
}

export function replaySession(header: ErgLabHeader, entries: Entry[]): ReplayResult {
  const s = header.start;
  const game = new GameMachine({ fast: header.fast, rng: seededRng(header.seed), settings: s.settings, initialSlots: s.slots });
  game.stallMs = config.timing.stallMs; // as in the app
  game.phase = s.phase;
  game.phaseStartMs = s.phaseStartMs;
  game.online = { ...s.online };
  game.preparedPlan = s.preparedPlan ? structuredClone(s.preparedPlan) : null;
  game.bests = { ...s.bests };
  game.knownBaselines = { ...(s.knownBaselines as Record<string, Baseline>) };
  const answers = entries.filter((e) => e[1] === 'vb').map((e) => e[2] as boolean);
  let next = 0;
  game.voiceBusy = () => answers[next++] ?? false;
  const effects: Effect[] = [];
  const g = game as unknown as Record<string, (...a: unknown[]) => unknown>;
  for (const [, type, data] of entries) {
    if (type === 'k') {
      game.tick(data as number);
      effects.push(...game.drainEffects());
    } else if (type === 'sample') game.sample(data as never);
    else if (type === 'stroke') game.stroke(data as never);
    else if (type === 'call') {
      const { m, a } = data as { m: string; a: unknown[] };
      g[m](...structuredClone(a));
    } else if (type === 'state') {
      const st = data as { bests: Record<string, number>; knownBaselines: Record<string, Baseline> };
      game.bests = { ...st.bests };
      game.knownBaselines = { ...st.knownBaselines };
    }
  }
  return { game, effects, check: compare(game, entries) };
}

/** The recorded round results against the replayed ones, round by round. */
function compare(game: GameMachine, entries: Entry[]): ReplayResult['check'] {
  const recorded = entries.filter((e) => e[1] === 'round').map((e) => e[2] as { roundId: string; totalsAfter: Record<string, number> });
  for (let i = 0; i < recorded.length; i++) {
    const a = recorded[i], b = game.history[i];
    if (!b) return { ok: false, rounds: i, firstDifference: `round ${i + 1} (${a.roundId}) never happened in the replay` };
    const want = JSON.stringify(a.totalsAfter), got = JSON.stringify(b.totalsAfter);
    if (a.roundId !== b.roundId || want !== got) {
      return { ok: false, rounds: i, firstDifference: `round ${i + 1}: recorded ${a.roundId} ${want}, replay ${b.roundId} ${got}` };
    }
  }
  return { ok: true, rounds: recorded.length };
}
