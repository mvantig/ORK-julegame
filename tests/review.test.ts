// Tests for the review fixes: lock-on chime and last-seconds ticks, Chunk Club technique
// rate gauge and fast-mode chunks, and the rower column in the CSV.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { config } from '../src/config';

// These tests step the clock by hand with a 5-second objective card.
const introS = config.timing.introS;
beforeAll(() => { config.timing.introS = 5; });
afterAll(() => { config.timing.introS = introS; });
import { GameMachine } from '../src/game/machine';
import { seededRng } from '../src/game/rng';
import { resultsCsv } from '../src/game/csv';
import { createChunkClub } from '../src/game/rounds/chunkClub';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import type { StrokeEvent } from '../src/erg/types';
import type { Effect, RoundContext } from '../src/game/types';

function stroke(slot: 1 | 2 | 3 | 4, t: number, rate: number, n: number, extra: Partial<StrokeEvent> = {}): StrokeEvent {
  return { slot, t, strokeCount: n, driveTimeS: 0.9, recoveryTimeS: 60 / rate - 0.9, powerW: 150, paceS500: 130, instRate: rate, ...extra };
}

function ctx(timeScale = 1): RoundContext {
  return {
    slots: [1], baselines: { 1: { ...DEFAULT_BASELINE } }, tolerance: 1, closeBand: 2,
    durationS: 180 * timeScale, timeScale, startMs: 0, rng: seededRng(1), emit: (_e: Effect) => {},
  };
}

describe('live sounds', () => {
  it('chimes once when a lane first locks on, and ticks in the last 5 seconds', () => {
    const g = new GameMachine({ rng: seededRng(1), settings: { order: 'mine', myItems: ['hitTheRate'], warmup: false } });
    g.tick(0);
    g.press('space');
    g.setSlot(1, { mode: 'manual' });
    [1, 2, 3].forEach((n) => g.stroke(stroke(1, n * 3000, 20, n)));
    g.press('space');
    g.press('space');
    g.tick(5000);
    g.tick(8000);
    expect(g.phase).toBe('live');
    g.drainEffects();
    const target = g.intent().targetRate!;
    const sfx = () => g.drainEffects().filter((e) => e.kind === 'sfx').map((e) => (e as { name: string }).name);
    let chimes = 0;
    for (let i = 0; i < 5; i++) {
      g.stroke(stroke(1, 10_000 + i * 3000, target, 10 + i));
      g.tick(10_000 + i * 3000);
      chimes += sfx().filter((n) => n === 'chime').length;
    }
    expect(chimes).toBe(1);
    // Last seconds: one tick per second for 5, 4, 3, 2, 1.
    let ticks = 0;
    for (let ms = 8000 + 40_000; ms < 8000 + 45_000; ms += 250) {
      g.tick(ms);
      ticks += sfx().filter((n) => n === 'tick').length;
    }
    expect(ticks).toBe(5);
  });
});

describe('Chunk Club', () => {
  it('shows a rate gauge in the technique chunk when the rate is outside 18-20', () => {
    const r = createChunkClub();
    r.start(ctx());
    // 10 strong strokes to reach the technique chunk.
    for (let i = 0; i < 10; i++) r.onStroke(stroke(1, 1000 + i * 2500, 24, i + 1, { powerW: 250 }));
    r.onTick(26_000);
    r.onStroke(stroke(1, 27_000, 26, 11));
    r.onTick(27_100);
    const v = r.liveView(1);
    expect(v.gauge?.kind).toBe('rate');
    expect(v.gauge?.label).toBe('18-20');
    // Back in the band: the ratio gauge returns.
    r.onStroke(stroke(1, 30_000, 19, 12));
    r.onTick(30_100);
    expect(r.liveView(1).gauge?.kind).toBe('ratio');
  });

  it('uses fewer strokes per chunk in fast mode, so it can be finished', () => {
    const r = createChunkClub();
    r.start(ctx(0.3));
    for (let i = 0; i < 9; i++) r.onStroke(stroke(1, 1000 + i * 2500, 20, i + 1));
    expect(r.liveView(1).big).toMatchObject({ kind: 'text' });
    r.onTick(1000 + 8 * 2500 + 2500); // it ends 2 s after the last stroke
    expect(r.done?.()).toBe(true);
  });
});

describe('CSV', () => {
  it('has a rower column', () => {
    const g = new GameMachine({ rng: seededRng(3) });
    expect(resultsCsv(g).split('\n')[0]).toContain('rower');
  });
});
