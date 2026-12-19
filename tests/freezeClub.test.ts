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
