import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';

// These tests step the clock by hand with a 5-second objective card.
const introS = config.timing.introS;
beforeAll(() => { config.timing.introS = 5; });
afterAll(() => { config.timing.introS = introS; });
import { GameMachine } from '../src/game/machine';
import { seededRng } from '../src/game/rng';
import { simulateGame } from '../src/game/simulate';
import { resultsCsv } from '../src/game/csv';
import type { StrokeEvent } from '../src/erg/types';

function stroke(slot: 1 | 2 | 3 | 4, t: number, rate: number, n: number): StrokeEvent {
  return { slot, t, strokeCount: n, driveTimeS: 0.9, recoveryTimeS: 60 / rate - 0.9, powerW: 150, paceS500: 130, instRate: rate };
}

describe('game state machine', () => {
  it('walks title → lobby → settings → intro → countdown → live → result → leaderboard → podium', () => {
    const g = new GameMachine({ rng: seededRng(1), settings: { order: 'mine', myItems: ['hitTheRate', 'hitTheRate', 'hitTheRate'], warmup: false } });
    g.tick(0);
    expect(g.phase).toBe('title');
    g.press('space');
    expect(g.phase).toBe('lobby');

    // Nobody joined yet: SPACE does nothing.
    g.press('space');
    expect(g.phase).toBe('lobby');

    // Slot 1 rows 3 strokes to join.
    g.setSlot(1, { mode: 'manual' });
    [1, 2, 3].forEach((n) => g.stroke(stroke(1, n * 3000, 20, n)));
    expect(g.slotInfo(1).joined).toBe(true);
    expect(g.drainEffects()).toContainEqual({ kind: 'sfx', name: 'pop' });

    g.press('space');
    expect(g.phase).toBe('settings');
    g.press('space');
    expect(g.phase).toBe('intro');
    expect(g.roundCount).toBe(3);

    g.tick(5000);
    expect(g.phase).toBe('countdown');
    g.tick(8000);
    expect(g.phase).toBe('live');

    const target = g.intent().targetRate!;
    expect(target).toBeGreaterThanOrEqual(18);
    // Hit the target 2 s after GO and hold it.
    for (let i = 0; i < 15; i++) g.stroke(stroke(1, 10_000 + i * 3000, target, 10 + i));
    g.tick(8000 + 45_000);
    expect(g.phase).toBe('result');
    const r = g.history[0].result.perSlot[1];
    expect(r.reactionS).toBeCloseTo(2);
    expect(r.points).toBe(Math.round(500 * (1 - 2 / 15)) + 500);
    expect(g.totals[1]).toBe(r.points);

    // A short game shows the leaderboard only after every second objective.
    g.press('space');
    expect(g.phase).toBe('intro');
    expect(g.objectiveNumber).toBe(2);
  });

  it('pause freezes the round timer', () => {
    const g = new GameMachine({ rng: seededRng(2), settings: { order: 'mine', myItems: ['hitTheRate'], warmup: false } });
    g.tick(0);
    g.press('space');
    g.setSlot(2, { mode: 'bot' });
    [1, 2, 3].forEach((n) => g.stroke(stroke(2, n * 1000, 20, n)));
    g.press('space');
    g.press('space');
    g.press('skip'); // intro -> countdown
    g.press('skip'); // countdown -> live
    expect(g.phase).toBe('live');
    g.tick(10_000);
    g.press('pause');
    g.tick(100_000);
    expect(g.phase).toBe('live');
    g.press('pause');
    g.tick(100_000 + 34_000);
    expect(g.phase).toBe('live');
    g.tick(100_000 + 36_000);
    expect(g.phase).toBe('result');
  });

  it('ESC (pressed twice in a game) goes back to the lobby', () => {
    const g = new GameMachine();
    g.press('space');
    g.setSlot(1, { mode: 'bot' });
    [1, 2, 3].forEach((n) => g.stroke(stroke(1, n * 1000, 20, n)));
    g.press('space');
    g.press('space');
    // In a game, one ESC only asks; a second one within 2 s ends the game.
    const phase = g.phase;
    g.press('escape');
    expect(g.phase).toBe(phase);
    expect(g.escArmed).toBe(true);
    g.tick(g.now + 2500);
    expect(g.escArmed).toBe(false);
    g.press('escape');
    g.tick(g.now + 500);
    g.press('escape');
    expect(g.phase).toBe('lobby');
    expect(g.slotInfo(1).joined).toBe(true);
  });
});

describe('full simulated games', () => {
  it('a 4-bot 20-minute random game runs to the podium with no errors', () => {
    const { game, effects, elapsedMs } = simulateGame({ seed: 7, bots: ['steady', 'beginner', 'showoff', 'steady'], settings: { gameMinutes: 20 } });
    expect(game.phase).toBe('podium');
    const n = game.history.length;
    expect(n).toBeGreaterThanOrEqual(12);
    // Ends on time: within a minute of the chosen length (the warm-up was before the timer here).
    expect(elapsedMs / 60000).toBeGreaterThan(17);
    expect(elapsedMs / 60000).toBeLessThan(21);
    expect(game.podiumStep).toBe(3);
    expect(Object.keys(game.titles).length).toBe(4);
    expect(new Set(Object.values(game.titles)).size).toBe(4); // everyone gets a different title
    expect(effects.some((e) => e.kind === 'voice')).toBe(true);
    for (const s of game.activeSlots) expect(game.totals[s]).toBeGreaterThan(0);
    const csv = resultsCsv(game);
    expect(csv.split('\r\n').length).toBe(1 + n * 4 + 1);
  });

  it('?fast=1 makes the game about 3x shorter', () => {
    const slow = simulateGame({ seed: 3, bots: ['steady'], settings: { gameMinutes: 5 } });
    const fast = simulateGame({ seed: 3, bots: ['steady'], settings: { gameMinutes: 5 }, fast: true });
    expect(fast.elapsedMs).toBeLessThan(slow.elapsedMs * 0.75);
  });

  it('a Beginner who follows calls beats a Show-off who overshoots them (most of the time)', () => {
    let beginnerWins = 0;
    const games = 20;
    for (let seed = 1; seed <= games; seed++) {
      // Rate objectives, where following the call is what counts.
      const { game } = simulateGame({ seed, bots: ['beginner', 'showoff'], settings: { pool: ['hitTheRate', 'rateLadder', 'ghostRhythm'] } });
      if (game.totals[1] > game.totals[2]) beginnerWins++;
    }
    expect(beginnerWins).toBeGreaterThanOrEqual(games * 0.7);
  });
});
