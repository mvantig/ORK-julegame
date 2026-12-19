// Freeze! with the real strokes from the 19 Dec 2026 club test (two games, four PM5s, ErgLab recordings).
// In game 2 every rower scored 0 in Freeze although they did ease off or stop after each EASY: the stop
// was only looked for right after their last stroke BEFORE the call (one more stroke after the call hid it),
// and "easy" meant under 30 W, while these rowers eased from 100-200 W to 50-70 W.
import { describe, expect, it } from 'vitest';
import fixture from './fixtures/freeze-club-2026-12-19.json';
import { createFreeze } from '../src/game/rounds/freeze';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { seededRng } from '../src/game/rng';
import type { Slot, StrokeEvent } from '../src/erg/types';
import { GameMachine } from '../src/game/machine';
import { createSplitSniper } from '../src/game/rounds/splitSniper';
import { config } from '../src/config';

type Game = { plan: { rowFromS: number; callAtS: number; endS: number }[]; strokes: Partial<StrokeEvent>[] };

function play(g: Game) {
  const slots = [1, 2, 3, 4] as Slot[];
  const r = createFreeze({ plan: g.plan.map((f) => ({ ...f, rate: 22 })) });
  r.start({
    slots, baselines: Object.fromEntries(slots.map((s) => [s, { ...DEFAULT_BASELINE }])), tolerance: 1, closeBand: 1.5,
    durationS: r.durationS, timeScale: 1, startMs: 0, rng: seededRng(1), emit: () => {},
  });
  const strokes = [...g.strokes].sort((a, b) => a.t! - b.t!);
  let k = 0;
  for (let now = 0; now <= r.durationS * 1000; now += 100) {
    while (k < strokes.length && strokes[k].t! <= now) r.onStroke({ strokeCount: 1, paceS500: 130, ...strokes[k++] } as StrokeEvent);
    r.onTick(now);
  }
  return r.result().perSlot;
}

describe('Freeze! on the 19 Dec 2026 club recordings', () => {
  it('game 2: everyone who eased off or stopped now scores', () => {
    const res = play((fixture as Record<string, Game>).round2);
    for (const s of [1, 2, 3, 4]) expect(res[s].hitShare).toBeGreaterThan(0);
    const pts = [1, 2, 3, 4].map((s) => res[s].points);
    expect(Math.max(...pts)).toBeGreaterThan(400);
    expect(new Set(pts).size).toBeGreaterThan(1); // still a race: not everybody the same
  });

  it('game 1 still has a clear winner', () => {
    const res = play((fixture as Record<string, Game>).round1);
    const pts = [1, 2, 3, 4].map((s) => res[s].points);
    expect(Math.max(...pts)).toBeGreaterThan(500);
  });

  it('rowing on through EASY at the same power never counts as freezing', () => {
    const plan = (fixture as Record<string, Game>).round2.plan;
    const strokes: Partial<StrokeEvent>[] = [];
    for (const slot of [1, 2, 3, 4]) {
      for (let t = 500 + slot * 200; t < 41000; t += 2600) strokes.push({ slot: slot as Slot, t, driveTimeS: 0.9, recoveryTimeS: 1.7, powerW: 120 + slot, instRate: 23 });
    }
    const res = play({ plan, strokes });
    for (const s of [1, 2, 3, 4]) {
      expect(res[s].hitShare).toBe(0);
      expect(res[s].note).toBeUndefined();
    }
  });
});

describe('Freeze! waits for slow rowers before judging a stop (Codex review of #46)', () => {
  it('rate 20, last stroke just before the window ends, then sitting still: still counts as a freeze', () => {
    // Call at 8 s, window ends at 12 s; strokes every 3 s up to 11.9 s, then nothing until the next freeze.
    const plan = [{ rowFromS: 0, callAtS: 8, endS: 12 }, { rowFromS: 12, callAtS: 30, endS: 34 }];
    const strokes: Partial<StrokeEvent>[] = [];
    for (const slot of [1, 2, 3, 4] as Slot[]) {
      for (let t = 2900; t <= 11_900; t += 3000) strokes.push({ slot, t: t + slot, driveTimeS: 1, recoveryTimeS: 2, powerW: 150, instRate: 20 });
      for (let t = 20_000; t < 30_000; t += 3000) strokes.push({ slot, t: t + slot, driveTimeS: 1, recoveryTimeS: 2, powerW: 150, instRate: 20 });
    }
    const res = play({ plan, strokes });
    for (const s of [1, 2, 3, 4]) expect(res[s].hitShare).toBeGreaterThan(0);
  });
});

// ---------- other fixes from the same recordings ----------

describe('a frozen or hidden window counts as a pause (19 Dec 2026: 11 s with no ticks and no erg data)', () => {
  const st = (slot: Slot, t: number): StrokeEvent => ({ slot, t, strokeCount: 1, driveTimeS: 0.9, recoveryTimeS: 2, powerW: 120, paceS500: 140, instRate: 20 });
  function liveGame(stallMs: number) {
    const g = new GameMachine({ rng: seededRng(2), settings: { order: 'mine', myItems: ['hitTheRate'], warmup: false } });
    g.stallMs = stallMs;
    g.tick(0);
    g.press('space');
    g.setSlot(1, { mode: 'manual' });
    [1, 2, 3].forEach((n) => g.stroke(st(1, n * 1000)));
    g.press('space');
    g.press('space');
    g.press('skip');
    g.press('skip');
    expect(g.phase).toBe('live');
    // Row every 3 s for 10 s, then the laptop freezes for 11 s, then rowing carries on.
    const t0 = g.now;
    for (let t = t0; t <= t0 + 10_000; t += 100) { g.tick(t); if ((t - t0) % 3000 === 0) g.stroke(st(1, t)); }
    for (let t = t0 + 21_000; t <= t0 + 30_000; t += 100) { g.tick(t); if ((t - t0) % 3000 === 0) g.stroke(st(1, t)); }
    return g;
  }
  it('the timer and the kept-rowing check skip the frozen seconds', () => {
    const g = liveGame(config.timing.stallMs);
    expect(g.participation(1)).toBe(1);
    expect(g.phaseElapsedS).toBeCloseTo(19, 0);
  });
  it('erg data arriving before the first tick after the stall is shifted the same way (Codex review of #47)', () => {
    const g = new GameMachine({ rng: seededRng(2), settings: { order: 'mine', myItems: ['hitTheRate'], warmup: false } });
    g.stallMs = config.timing.stallMs;
    g.tick(0);
    g.press('space');
    g.setSlot(1, { mode: 'manual' });
    [1, 2, 3].forEach((n) => g.stroke(st(1, n * 1000)));
    g.press('space');
    g.press('space');
    g.press('skip');
    g.press('skip');
    const t0 = g.now;
    for (let t = t0; t <= t0 + 10_000; t += 100) { g.tick(t); if ((t - t0) % 3000 === 0) g.stroke(st(1, t)); }
    // The app delivers the buffered strokes first, then ticks.
    g.stroke(st(1, t0 + 21_000));
    g.stroke(st(1, t0 + 21_050));
    g.tick(t0 + 21_100);
    expect(g.phaseElapsedS).toBeCloseTo(10.1, 1);
    expect(g.participation(1)).toBe(1);
  });
  it('without it, the rower would have been marked as stopping', () => {
    const g = liveGame(Infinity);
    expect(g.participation(1)).toBeLessThan(1);
  });
});

describe('Split Sniper window scales with the split (19 Dec 2026: ±1 s gave almost no hits)', () => {
  it('±4% of your own warm-up split on Normal: about ±6 s at 2:40', () => {
    const r = createSplitSniper();
    r.start({
      slots: [1], baselines: { 1: { ...DEFAULT_BASELINE, splitS500: 160, measured: true } }, tolerance: 1, closeBand: 1.5,
      durationS: 50, timeScale: 1, startMs: 0, rng: seededRng(1), emit: () => {},
    });
    const paces = [166, 154, 160, 163, 158, 175, 145, 161];
    paces.forEach((p, i) => r.onStroke({ slot: 1, t: 6000 + i * 3000, strokeCount: i, driveTimeS: 0.9, recoveryTimeS: 2, powerW: 100, paceS500: p, instRate: 20 }));
    r.onTick(30_000);
    expect(r.result().perSlot[1].hitShare).toBeCloseTo(6 / 8);
    const v = r.liveView(1);
    expect(v.gauge && 'tolerance' in v.gauge && v.gauge.tolerance).toBeCloseTo(6.4);
  });
});
