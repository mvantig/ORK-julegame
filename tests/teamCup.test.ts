// The team cup (fills while rowers are on target) and playing without a warm-up.
import { describe, expect, it } from 'vitest';
import { simulateGame } from '../src/game/simulate';
import type { BotKind } from '../src/game/machine';
import { DEFAULT_BASELINE } from '../src/game/baseline';

const bots: BotKind[] = ['steady', 'steady', 'steady', 'beginner'];

describe('team cup', () => {
  it('fills during a game and celebrates each full cup', () => {
    const { game, effects } = simulateGame({ seed: 3, bots, settings: { gameMinutes: 10 }, fast: true });
    expect(game.phase).toBe('podium');
    expect(game.cupsFilled).toBeGreaterThanOrEqual(1);
    const cheers = effects.filter((e) => e.kind === 'voice' && /Team cup full/.test(e.text)).length;
    expect(cheers).toBe(game.cupsFilled);
    expect(game.cup).toBeGreaterThanOrEqual(0);
    expect(game.cup).toBeLessThan(1);
  });

  it('stays empty when switched off', () => {
    const { game, effects } = simulateGame({ seed: 3, bots, settings: { gameMinutes: 10, teamCup: false }, fast: true });
    expect(game.cupsFilled).toBe(0);
    expect(game.cup).toBe(0);
    expect(effects.some((e) => e.kind === 'voice' && /Team cup/.test(e.text))).toBe(false);
  });
});

describe('warm-up on or off', () => {
  it('remembers each person\'s measured warm-up by name', () => {
    const { game } = simulateGame({ seed: 5, bots, settings: { gameMinutes: 10 }, fast: true });
    const names = game.activeSlots.map((s) => game.rowerName(s).trim().toLowerCase());
    for (const n of names) expect(game.knownBaselines[n]?.measured).toBe(true);
  });

  it('without a warm-up, uses the remembered numbers, or a standard rower for someone new', () => {
    const first = simulateGame({ seed: 5, bots, settings: { gameMinutes: 10 }, fast: true }).game;
    const known = { [first.rowerName(1).toLowerCase()]: { ...first.knownBaselines[first.rowerName(1).toLowerCase()], splitS500: 111 } };
    const { game } = simulateGame({ seed: 5, bots, settings: { gameMinutes: 10, warmup: false }, fast: true, knownBaselines: known });
    expect(game.history.length).toBeGreaterThan(0);
    expect(game.baselineFor(1).splitS500).toBe(111);
    expect(game.baselineFor(2)).toEqual(DEFAULT_BASELINE);
  });
});
