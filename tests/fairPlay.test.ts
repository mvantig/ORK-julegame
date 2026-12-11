// "Fair play" batch (Astra review, 11 Dec 2026): no points for not rowing, Freeze for any number of
// players, S voids an event, shared places, straight to the podium after the last event.
import { describe, expect, it } from 'vitest';
import { GameMachine } from '../src/game/machine';
import { seededRng } from '../src/game/rng';
import { OBJECTIVES } from '../src/game/rounds';
import { activeFactor, freezePlacePoints, scoreRateStretch, sharedPlaces, withParticipation } from '../src/game/scoring';
import type { Slot, StrokeEvent } from '../src/erg/types';

function liveGame(id: string, n: number, items: string[] = [id], fast = true) {
  const g = new GameMachine({
    fast, rng: seededRng(7), settings: { warmup: false, order: 'mine', myItems: items },
    initialSlots: Array.from({ length: n }, () => ({ mode: 'manual' as const, joined: true })),
  });
  g.tick(0);
  g.press('space'); // title → lobby
  g.press('space'); // lobby → settings
  g.press('space'); // start
  for (let i = 0; i < 10 && g.phase !== 'live'; i++) g.press('skip');
  return g;
}

/** Play the live event to the end. rowing(slot, msSinceGo) says who is rowing (at the called rate). */
function play(g: GameMachine, rowing: (slot: Slot, ms: number) => boolean) {
  const t0 = g.now;
  const next: Record<number, number> = {};
  for (let now = t0; g.phase === 'live' && now < t0 + 300_000; now += 20) {
    for (const slot of g.activeSlots) {
      const rate = g.intent(slot).targetRate ?? 22;
      next[slot] ??= t0 + 300 + slot * 37;
      if (now < next[slot]) continue;
      const period = 60_000 / rate;
      next[slot] += period;
      if (!rowing(slot, now - t0)) continue;
      g.stroke({ slot, t: now, catchT: now, strokeCount: 1, driveTimeS: 0.8, recoveryTimeS: period / 1000 - 0.8, powerW: 200, paceS500: 110, instRate: rate, monitorRate: Math.round(rate) } as StrokeEvent);
    }
    g.tick(now);
  }
  return g.history[g.history.length - 1];
}

describe('keep rowing', () => {
  it('a steady rower keeps all points; stopping early loses most of them', () => {
    const steady = Array.from({ length: 16 }, (_, i) => 1000 + i * 2700);
    expect(activeFactor(steady, 0, 45_000)).toBe(1);
    // Astra's case: two good strokes, then nothing for 40 s.
    const strokes = [{ t: 2000, rate: 22 }, { t: 4700, rate: 22 }];
    const sc = scoreRateStretch(strokes, 0, 22, 1);
    const f = activeFactor(strokes.map((s) => s.t), 0, 45_000);
    expect(Math.round(sc.points * f)).toBeLessThan(300); // was 933
    // A 15 s breather in the middle still keeps most of the points.
    const rest = steady.filter((t) => t < 15_000 || t > 30_000);
    expect(activeFactor(rest, 0, 45_000)).toBeGreaterThan(0.8);
  });

  it('no strokes, no points', () => {
    expect(withParticipation(300, 0)).toBe(0);
    expect(withParticipation(10, 3)).toBe(50);
  });

  for (const n of [1, 4, 8]) {
    it(`${n} ergs: nobody rowing scores nothing in any event`, () => {
      const scored = OBJECTIVES.filter((o) => n >= o.minPlayers).flatMap((o) => {
        const h = play(liveGame(o.id, n), () => false);
        return Object.entries(h.result.perSlot).filter(([, r]) => r.points > 0).map(([s, r]) => `${o.id}#${s}=${r.points}`);
      });
      expect(scored).toEqual([]);
    });
  }

  it('in every event a rower who stops after 5 s scores well below one who keeps going', () => {
    const bad = OBJECTIVES.filter((o) => !['freeze', 'microMayhem'].includes(o.id)).flatMap((o) => {
      const h = play(liveGame(o.id, 4, [o.id], false), (slot, ms) => slot !== 2 || ms < 5000);
      const quitter = h.result.perSlot[2].points;
      const rower = h.result.perSlot[1].points;
      return quitter > Math.max(150, rower * 0.6) ? [`${o.id}: quitter ${quitter} vs ${rower}`] : [];
    });
    expect(bad).toEqual([]);
  });
});

describe('Freeze with more players', () => {
  it('4 players: 1000/800/600/400 as before; 8 players: every place scores', () => {
    const four = freezePlacePoints({ 1: 0.1, 2: 0.2, 3: 0.3, 4: 0.4 });
    expect([1, 2, 3, 4].map((s) => four[s].points)).toEqual([1000, 800, 600, 400]);
    const eight = freezePlacePoints(Object.fromEntries([1, 2, 3, 4, 5, 6, 7, 8].map((s) => [s, s / 10])));
    const pts = [1, 2, 3, 4, 5, 6, 7, 8].map((s) => eight[s].points);
    expect(pts[0]).toBe(1000);
    expect(pts[7]).toBe(400);
    expect(pts.every((p, i) => i === 0 || p < pts[i - 1])).toBe(true);
  });
});

describe('S voids the event', () => {
  it('ending an event with S gives no points and keeps the streaks', () => {
    const g = liveGame('hitTheRate', 2, ['hitTheRate', 'hitTheRate', 'rateLadder']);
    play(g, () => true);
    const streaks = { ...g.streaks };
    const totals = { ...g.totals };
    for (let i = 0; i < 10 && g.phase !== 'live'; i++) g.press(g.phase === 'countdown' ? 'skip' : 'space');
    expect(g.phase).toBe('live');
    // Row for a while, then the coach presses S.
    const t0 = g.now;
    for (let now = t0; now < t0 + 10_000; now += 100) {
      if (now % 2700 < 100) for (const slot of g.activeSlots) g.stroke({ slot, t: now, catchT: now, strokeCount: 1, driveTimeS: 0.8, recoveryTimeS: 1.9, powerW: 200, paceS500: 110, instRate: 22, monitorRate: 22 } as StrokeEvent);
      g.tick(now);
    }
    g.press('skip');
    const h = g.history[g.history.length - 1];
    expect(h.skipped).toBe(true);
    expect(Object.values(h.result.perSlot).every((r) => r.points === 0)).toBe(true);
    expect(g.totals).toEqual(totals);
    expect(g.streaks).toEqual(streaks);
  });
});

describe('places', () => {
  it('equal totals share a place', () => {
    expect(sharedPlaces({ 1: 500, 2: 900, 3: 900, 4: 100 }, [1, 2, 3, 4])).toEqual({ 1: 3, 2: 1, 3: 1, 4: 4 });
  });

  it('after the last event the game goes straight to the podium', () => {
    const g = liveGame('hitTheRate', 3);
    play(g, () => true);
    expect(g.phase).toBe('result');
    g.press('space');
    expect(g.phase).toBe('podium');
  });

  it('the intro card waits while the voice is still reading it (at most a few seconds)', () => {
    const g = new GameMachine({
      fast: false, rng: seededRng(7), settings: { warmup: false, order: 'mine', myItems: ['microMayhem'] },
      initialSlots: [{ mode: 'manual', joined: true }],
    });
    let busy = true;
    g.voiceBusy = () => busy;
    g.tick(0);
    g.press('space'); g.press('space'); g.press('space');
    let now = 0;
    while (g.phase !== 'intro' && now < 60_000) g.tick((now += 100));
    const start = now;
    while (g.phase === 'intro' && now - start < 9_000) g.tick((now += 100));
    expect(g.phase).toBe('intro'); // 9 s in, still reading
    busy = false;
    g.tick((now += 100));
    expect(g.phase).toBe('countdown');
  });
});
