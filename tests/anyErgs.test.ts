// Any number of ergs, 1 to 8: lobby add/remove, layouts, pairs for odd numbers, whole games.
import { describe, expect, it } from 'vitest';
import { MAX_ERGS, SLOTS, type Slot } from '../src/erg/types';
import { GameMachine } from '../src/game/machine';
import { seededRng } from '../src/game/rng';
import { assignGroups, makePairs, planFixed, READY_SESSIONS, type PlanItem } from '../src/game/session';
import { simulateGame } from '../src/game/simulate';
import { laneLayout, layoutChoiceMatters } from '../src/ui/layout';
import type { BotKind } from '../src/game/machine';

const bots = (n: number): BotKind[] => Array.from({ length: n }, (_, i) => (['steady', 'beginner', 'showoff'] as BotKind[])[i % 3]);
const slots = (n: number) => SLOTS.slice(0, n);

describe('any number of ergs', () => {
  it('has 8 slots, each with its own colour number and avatar', () => {
    expect(MAX_ERGS).toBe(8);
    expect(SLOTS).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    const g = new GameMachine();
    expect(g.slots.length).toBe(8);
    expect(new Set(g.slots.map((s) => s.avatar)).size).toBe(8);
  });

  it('the lobby starts with 1 erg; Add and Remove change it between 1 and 8, only in the lobby', () => {
    const g = new GameMachine();
    g.tick(0);
    g.addErg(); // still on the title screen: nothing happens
    expect(g.ergCount).toBe(1);
    g.press('space'); // lobby
    for (let i = 0; i < 10; i++) g.addErg();
    expect(g.ergCount).toBe(8);
    expect(g.lobbySlots).toEqual(SLOTS);
    g.setSlot(8, { mode: 'bot' });
    g.removeErg();
    expect(g.ergCount).toBe(7);
    expect(g.slotInfo(8).mode).toBe('off'); // the removed erg is switched off
    for (let i = 0; i < 10; i++) g.removeErg();
    expect(g.ergCount).toBe(1);
  });

  it('an erg switched on with a number key shows its tile, even beyond the chosen count', () => {
    const g = new GameMachine();
    g.setSlot(6, { mode: 'bot' });
    expect(g.ergCount).toBe(6);
  });

  it('layouts: 1 big, 2 side by side, 3-4 grid or row, 5-6 three across, 7-8 four across', () => {
    expect(laneLayout(1, 'grid')).toEqual({ cols: 1, rows: 1, size: 'big' });
    expect(laneLayout(2, 'grid')).toEqual({ cols: 2, rows: 1, size: 'big' });
    expect(laneLayout(3, 'grid')).toEqual({ cols: 2, rows: 2, size: 'big' });
    expect(laneLayout(4, 'row')).toEqual({ cols: 4, rows: 1, size: 'row' });
    expect(laneLayout(5, 'row')).toEqual({ cols: 3, rows: 2, size: 'compact' });
    expect(laneLayout(8, 'grid')).toEqual({ cols: 4, rows: 2, size: 'compact' });
    for (let n = 1; n <= 8; n++) {
      const l = laneLayout(n, 'grid');
      expect(l.cols * l.rows).toBeGreaterThanOrEqual(n);
    }
    expect([1, 2, 3, 4, 5].map(layoutChoiceMatters)).toEqual([false, false, true, true, false]);
  });

  it('pairs for 5 to 8 players: everyone in exactly one group, groups of 2 and one 3 if odd', () => {
    for (let n = 5; n <= 8; n++) {
      const groups = makePairs(slots(n), seededRng(n));
      expect(groups.flat().sort((a, b) => a - b)).toEqual(slots(n));
      expect(groups.length).toBe(Math.floor(n / 2));
      expect(groups.filter((g) => g.length === 3).length).toBe(n % 2);
      expect(groups.every((g) => g.length === 2 || g.length === 3)).toBe(true);
    }
  });

  it('two pairs objectives in a row get a different pairing', () => {
    const items: PlanItem[] = ['pairRate', 'pairLadder'].map((id) => ({ kind: 'objective', id, leaderboard: true }));
    for (let seed = 1; seed < 10; seed++) {
      const [a, b] = assignGroups(items, slots(6), seededRng(seed)) as { groups?: Slot[][] }[];
      const key = (g?: Slot[][]) => JSON.stringify(g!.map((x) => [...x].sort()).sort());
      expect(key(a.groups)).not.toBe(key(b.groups));
    }
  });

  it('Tug of War three times on 4 ergs: everyone partners each of the other three once', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const items = planFixed(['tugOfWar', 'tugOfWar', 'tugOfWar'], { players: slots(4), minutes: 5, rng: seededRng(seed) });
      const partners = new Set<string>();
      for (const it of items) {
        const g = (it as { groups?: Slot[][] }).groups!;
        expect(g).toHaveLength(2);
        for (const side of g) partners.add([...side].sort().join('+'));
      }
      expect(partners.size).toBe(6); // 12, 34, 13, 24, 14, 23
    }
  });

  it('team objectives include all 8; 1 player gets only solo objectives', () => {
    const eight = planFixed(READY_SESSIONS.crewNight, { players: slots(8), minutes: 10, rng: seededRng(1) });
    const crew = eight.find((i) => i.kind === 'objective' && i.id === 'ghostCrew') as { groups?: Slot[][] };
    expect(crew.groups).toEqual([slots(8)]);
    const one = planFixed(READY_SESSIONS.crewNight, { players: [1], minutes: 10, rng: seededRng(1) });
    expect(one.every((i) => i.kind !== 'objective' || ['ghostRhythm', 'hitTheRate', 'rateLadder'].includes(i.id))).toBe(true);
  });

  for (const n of [1, 3, 5, 8]) {
    it(`a whole game plays to the podium with ${n} bot${n === 1 ? '' : 's'}`, () => {
      const { game } = simulateGame({ seed: 20 + n, bots: bots(n), settings: { gameMinutes: 10, order: 'crewNight' }, fast: true });
      expect(game.phase).toBe('podium');
      expect(game.activeSlots).toEqual(slots(n));
      for (const h of game.history) {
        // Every player has a score for every objective, and pairs cover everybody once.
        for (const s of slots(n)) expect(h.result.perSlot[s]).toBeDefined();
        if (h.mode === 'pairs') expect(h.result.groups!.flatMap((g) => g.members).sort()).toEqual(slots(n));
      }
      if (n >= 4) expect(game.history.some((h) => h.mode === 'pairs')).toBe(true);
    });
  }
});
