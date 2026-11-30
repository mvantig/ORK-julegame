// The last objective as a bonus round with double points, and the power glow.
import { describe, expect, it } from 'vitest';
import { simulateGame } from '../src/game/simulate';
import type { BotKind } from '../src/game/machine';
import { powerGlow } from '../src/ui/screens/Live';

const bots: BotKind[] = ['steady', 'showoff', 'beginner'];

describe('bonus round', () => {
  it('doubles the points of the last objective only (on by default)', () => {
    const { game } = simulateGame({ seed: 9, bots, settings: { gameMinutes: 10 }, fast: true });
    const h = game.history;
    expect(h.length).toBeGreaterThan(1);
    expect(h.map((x) => !!x.double)).toEqual(h.map((_, i) => i === h.length - 1));
    // Totals add up: each objective's (doubled) points plus streak bonus.
    for (const s of game.activeSlots) {
      const sum = h.reduce((a, x) => a + (x.result.perSlot[s]?.points ?? 0) + (x.streakBonus[s] ?? 0), 0);
      expect(game.totals[s]).toBe(sum);
    }
  });

  it('can be switched off', () => {
    const { game } = simulateGame({ seed: 9, bots, settings: { gameMinutes: 10, finalDouble: false }, fast: true });
    expect(game.history.some((x) => x.double)).toBe(false);
  });

  it('gives the same game twice the last objective points when on', () => {
    const on = simulateGame({ seed: 9, bots, settings: { gameMinutes: 10 }, fast: true }).game.history.at(-1)!;
    const off = simulateGame({ seed: 9, bots, settings: { gameMinutes: 10, finalDouble: false }, fast: true }).game.history.at(-1)!;
    for (const s of [1, 2, 3]) expect(on.result.perSlot[s]!.points).toBe(off.result.perSlot[s]!.points * 2);
  });
});

describe('power glow', () => {
  it('grows with power against the rower\'s own normal power', () => {
    expect(powerGlow(150, 150, false)).toBe(0);
    expect(powerGlow(0, 150, true)).toBe(0);
    expect(powerGlow(150, 150, true)).toBeCloseTo(0.63, 2);
    expect(powerGlow(240, 150, true)).toBe(1);
    expect(powerGlow(400, 150, true)).toBe(1);
    expect(powerGlow(75, 150, true)).toBeLessThan(powerGlow(150, 150, true));
  });
});
