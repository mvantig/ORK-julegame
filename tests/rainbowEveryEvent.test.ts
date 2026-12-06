// The rainbow (rowing in sync) in every event and for any crew size: catching together at the called
// rate brings it, the same rate with catches spread out does not (that is "all on target", the gold pill).
import { describe, expect, it } from 'vitest';
import { GameMachine } from '../src/game/machine';
import { OBJECTIVES } from '../src/game/rounds';
import { seededRng } from '../src/game/rng';
import type { StrokeEvent } from '../src/erg/types';

function liveGame(id: string, n: number) {
  const g = new GameMachine({
    fast: true, rng: seededRng(7), settings: { warmup: false, order: 'mine', myItems: [id] },
    initialSlots: Array.from({ length: n }, () => ({ mode: 'manual' as const, joined: true })),
  });
  g.tick(0);
  g.press('space'); // title → lobby
  g.press('space'); // lobby → settings
  g.press('space'); // start
  for (let i = 0; i < 10 && g.phase !== 'live'; i++) g.press('skip');
  return g;
}

/** Everyone rows the called rate for 15 s on a shared beat; `offset(i)` is each rower's catch offset in ms. */
function row(g: GameMachine, offset: (i: number) => number) {
  const slots = [...g.activeSlots];
  const t0 = g.now;
  let beat = t0 + 200;
  let period = 60_000 / (g.intent().targetRate ?? 22);
  const done = slots.map(() => false);
  let seen = false;
  for (let now = t0; now < t0 + 15_000 && g.phase === 'live'; now += 10) {
    slots.forEach((slot, i) => {
      const t = beat + offset(i);
      if (done[i] || t > now) return;
      done[i] = true;
      const rate = 60_000 / period;
      g.stroke({ slot, t, catchT: t, strokeCount: 1, driveTimeS: 0.8, recoveryTimeS: period / 1000 - 0.8, powerW: 200, paceS500: 110, instRate: rate, monitorRate: Math.round(rate) } as StrokeEvent);
    });
    if (done.every(Boolean)) {
      beat += period;
      period = 60_000 / (g.intent().targetRate ?? 22);
      done.fill(false);
    }
    g.tick(now);
    seen ||= g.rowingInSync;
  }
  return seen;
}

const ids = OBJECTIVES.map((o) => o.id);

describe('rainbow in every event', () => {
  for (const n of [2, 4, 8]) {
    it(`${n} rowers catching together get the rainbow in every event`, () => {
      const missed = ids.filter((id) => !row(liveGame(id, n), (i) => i * 20));
      expect(missed).toEqual([]);
    });
    it(`${n} rowers on the same rate but catching apart do not`, () => {
      const shown = ids.filter((id) => row(liveGame(id, n), (i) => (i * 2400) / n));
      expect(shown).toEqual([]);
    });
  }
  it('one rower never gets it', () => {
    expect(ids.filter((id) => row(liveGame(id, 1), () => 0))).toEqual([]);
  });
});
