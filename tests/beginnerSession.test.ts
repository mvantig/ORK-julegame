// The ready-made Beginner session: simple events with one clear target, about 10 minutes.
import { describe, expect, it } from 'vitest';
import { simulateGame } from '../src/game/simulate';
import { objective } from '../src/game/rounds';
import type { Slot } from '../src/erg/types';
import { planFixed, planSeconds, READY_SESSIONS } from '../src/game/session';

const list = READY_SESSIONS.beginner;

describe('Beginner session', () => {
  it('has only easy events (plus a Sleigh break) and ends on Freeze!', () => {
    for (const id of list.filter((x) => x !== 'sleigh')) expect(objective(id)?.effort, id).toBe('easy');
    expect(list).toContain('sleigh');
    expect(list[list.length - 1]).toBe('freeze');
  });

  it('takes about 8 to 9 planned minutes at normal length for 1 to 8 ergs', () => {
    for (const n of [1, 2, 4, 8]) {
      const plan = planFixed(list, { players: Array.from({ length: n }, (_, i) => (i + 1) as Slot), minutes: 10, rng: () => 0.3 });
      const min = planSeconds(plan, 'normal', 10) / 60;
      expect(min, `${n} ergs`).toBeGreaterThan(7.5);
      expect(min, `${n} ergs`).toBeLessThan(9.5);
    }
  });

  it('plays to the podium with 1, 2, 4 and 8 bots', () => {
    for (const n of [1, 2, 4, 8]) {
      const bots = (['beginner', 'steady', 'showoff', 'beginner', 'steady', 'showoff', 'beginner', 'steady'] as const).slice(0, n);
      const { game } = simulateGame({ seed: 70 + n, bots: [...bots], settings: { order: 'beginner' }, fast: true });
      expect(game.phase, `${n} ergs`).toBe('podium');
      expect(game.history.length, `${n} ergs`).toBe(6);
      expect(game.history[game.history.length - 1].roundId).toBe(n === 1 ? 'hitTheRate' : 'freeze');
    }
  });
});
