// Tests for polish step 2: fun awards on the result screen, the "everyone on target" sound,
// and the whistle when an objective ends.
import { describe, expect, it } from 'vitest';
import { roundAwards } from '../src/game/awards';
import { simulateGame } from '../src/game/simulate';
import type { BotKind } from '../src/game/machine';
import type { RoundResult } from '../src/game/types';

const r = (points: number, reactionS: number | null, hitShare: number, strokes = 10) => ({ points, hit: true, reactionS, hitShare, strokes });

describe('round awards', () => {
  const base = {
    roundId: 'hitTheRate',
    rowers: { 1: 'Kari', 2: 'Ola', 3: 'Per' },
    ranksBefore: { 1: 1, 2: 2, 3: 3 },
    ranksAfter: { 1: 1, 2: 2, 3: 3 },
    slots: [1, 2, 3],
  };

  it('gives the fastest hit and the most on target to two different people', () => {
    const result: RoundResult = { roundId: 'hitTheRate', perSlot: { 1: r(500, 0.4, 0.5), 2: r(400, 1.2, 0.9), 3: r(100, null, 0.1) } };
    const a = roundAwards({ ...base, result });
    expect(a.map((x) => [x.slot, x.icon])).toEqual([[1, '⚡'], [2, '🎯']]);
    expect(a[0].detail).toBe('0.4 s');
    expect(a[1].detail).toBe('90%');
  });

  it('never gives two awards to the same person, and at most two', () => {
    const result: RoundResult = { roundId: 'hitTheRate', perSlot: { 1: r(900, 0.3, 0.95, 20), 2: r(100, 2, 0.2, 10), 3: r(50, null, 0.1, 9) } };
    const a = roundAwards({ ...base, ranksBefore: { 1: 3, 2: 1, 3: 2 }, ranksAfter: { 1: 1, 2: 2, 3: 3 }, result });
    expect(a.length).toBeLessThanOrEqual(2);
    expect(new Set(a.map((x) => x.slot)).size).toBe(a.length);
    expect(a[0]).toMatchObject({ slot: 1, icon: '⚡' });
  });

  it('names a big climber (2 places or more)', () => {
    const result: RoundResult = { roundId: 'freeze', perSlot: { 1: r(100, null, 0.2), 2: r(100, null, 0.2), 3: r(800, null, 0.3) } };
    const a = roundAwards({ ...base, roundId: 'freeze', ranksBefore: { 1: 1, 2: 2, 3: 3 }, ranksAfter: { 1: 2, 2: 3, 3: 1 }, result });
    expect(a[0]).toMatchObject({ slot: 3, icon: '🚀', detail: 'up 2 places' });
  });

  it('gives no awards when rowing alone', () => {
    const result: RoundResult = { roundId: 'hitTheRate', perSlot: { 1: r(500, 0.4, 0.9) } };
    expect(roundAwards({ ...base, slots: [1], result })).toEqual([]);
  });
});

describe('whole game with bots', () => {
  const bots: BotKind[] = ['steady', 'steady', 'showoff', 'beginner'];
  it('blows the whistle at the end of every objective, and stores awards with each result', () => {
    const { game, effects } = simulateGame({ seed: 7, bots, settings: { gameMinutes: 10, order: 'random' }, fast: true });
    const sfx = (name: string) => effects.filter((e) => e.kind === 'sfx' && e.name === name).length;
    expect(game.phase).toBe('podium');
    for (const h of game.history) {
      expect(Array.isArray(h.awards)).toBe(true);
      expect(h.awards!.length).toBeLessThanOrEqual(2);
    }
    expect(game.history.some((h) => h.awards!.length > 0)).toBe(true);
    expect(sfx('whistle')).toBe(game.history.length);
    // Steady bots hit the calls together, so "everyone on target" happens at least once in a game.
    expect(sfx('sync')).toBeGreaterThan(0);
  });
});
