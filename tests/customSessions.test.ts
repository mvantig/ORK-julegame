// Build my own: events with their own length, solo swaps with too few ergs, saved sessions.
import { describe, expect, it } from 'vitest';
import { GameMachine } from '../src/game/machine';
import { createRound } from '../src/game/rounds';
import { itemKey, parseItem, planFixed, planSeconds } from '../src/game/session';
import type { Slot } from '../src/erg/types';

const rng = () => 0.3;

describe('custom sessions', () => {
  it('reads items with and without their own length', () => {
    expect(parseItem('hitTheRate')).toEqual({ id: 'hitTheRate' });
    expect(parseItem('hitTheRate:long')).toEqual({ id: 'hitTheRate', length: 'long' });
    expect(parseItem('sleigh')).toEqual({ id: 'sleigh' });
    expect(itemKey('tugOfWar', 'short')).toBe('tugOfWar:short');
    expect(itemKey('sleigh', 'short')).toBe('sleigh');
  });

  it('keeps each event\'s length in the plan and the time', () => {
    const plan = planFixed(['hitTheRate:short', 'sleigh', 'hitTheRate:long'], { players: [1], minutes: 10, rng });
    expect(plan.map((p) => (p.kind === 'objective' ? p.length : 'sleigh'))).toEqual(['short', 'sleigh', 'long']);
    const both = planSeconds(plan, 'normal', 10);
    const normal = planSeconds(planFixed(['hitTheRate', 'sleigh', 'hitTheRate'], { players: [1], minutes: 10, rng }), 'normal', 10);
    // short 30 s + long 60 s = two normal 45 s events
    expect(both).toBe(normal);
  });

  it('plays the solo version of pairs and team events with too few ergs, and says so', () => {
    const plan = planFixed(['pairRate:long', 'tugOfWar'], { players: [1, 2] as Slot[], minutes: 10, rng });
    expect(plan[0]).toMatchObject({ kind: 'objective', id: 'hitTheRate', swappedFrom: 'pairRate', length: 'long' });
    expect(plan[1]).toMatchObject({ kind: 'objective', id: 'tugOfWar' });
    expect((plan[1] as { swappedFrom?: string }).swappedFrom).toBeUndefined();
  });

  it('plays the game with the event lengths from the built session', () => {
    const g = new GameMachine({ rng, settings: { order: 'mine', myItems: ['hitTheRate:short', 'snowballThrow:long'], myName: 'Test' } });
    g.press('space'); // lobby
    g.startGame();
    // skip the warm-up straight to the first event
    while (g.phase !== 'intro' && g.phase !== 'podium') g.press('skip');
    expect(g.round?.id).toBe('hitTheRate');
    expect(g.roundLength).toBe('short');
    expect(g.round?.durationS).toBe(createRound('hitTheRate', 'short').durationS);
  });
});
