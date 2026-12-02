// Rowing in sync: the rainbow comes after 3 shared catches in a row and goes when someone is late.
import { describe, expect, it } from 'vitest';
import { StrokeSync } from '../src/game/strokeSync';
import type { StrokeEvent } from '../src/erg/types';

const st = (slot: number, t: number) => ({ slot, t, catchT: t }) as unknown as StrokeEvent;

describe('stroke sync', () => {
  it('needs everyone within 250 ms, 3 strokes in a row', () => {
    const s = new StrokeSync();
    const rowers = [1, 2, 3];
    for (let k = 0; k < 3; k++) {
      const t0 = 1000 + k * 2700;
      s.stroke(st(1, t0), rowers);
      s.stroke(st(2, t0 + 80), rowers);
      s.tick(t0 + 100);
      s.stroke(st(3, t0 + 200), rowers);
      s.tick(t0 + 300);
    }
    expect(s.count).toBe(3);
    expect(s.active(1000 + 2 * 2700 + 300)).toBe(true);
  });
  it('one late rower breaks the run', () => {
    const s = new StrokeSync();
    const rowers = [1, 2];
    for (let k = 0; k < 3; k++) { s.stroke(st(1, k * 2500), rowers); s.stroke(st(2, k * 2500 + 50), rowers); }
    expect(s.count).toBe(3);
    s.stroke(st(1, 7500), rowers);
    s.stroke(st(2, 7500 + 600), rowers); // 600 ms late: no shared stroke
    s.tick(7500 + 1300);                 // and the shared stroke never completes
    expect(s.count).toBe(0);
  });
  it('does nothing for one rower, and fades when the room stops', () => {
    const s = new StrokeSync();
    s.stroke(st(1, 0), [1]);
    expect(s.count).toBe(0);
    for (let k = 0; k < 3; k++) { s.stroke(st(1, k * 2500), [1, 2]); s.stroke(st(2, k * 2500), [1, 2]); }
    expect(s.active(5000 + 3000)).toBe(true);
    s.tick(5000 + 4500);
    expect(s.active(5000 + 4500)).toBe(false);
  });
});

describe('stroke sync with real PM5 timing', () => {
  const pm = (slot: number, catchT: number, arrives: number) => ({ slot, t: arrives, catchT }) as unknown as StrokeEvent;
  it('counts catches that arrive 900 ms late, with a tick between rowers', () => {
    const s = new StrokeSync();
    for (let k = 0; k < 3; k++) {
      const c = 1000 + k * 2700;
      s.stroke(pm(1, c, c + 900), [1, 2]);
      s.tick(c + 1000);
      s.stroke(pm(2, c + 100, c + 1050), [1, 2]);
    }
    expect(s.count).toBe(3);
  });
  it('counts catches that arrive out of order', () => {
    const s = new StrokeSync();
    s.stroke(pm(2, 1100, 1900), [1, 2]);
    s.stroke(pm(1, 1000, 1950), [1, 2]);
    expect(s.count).toBe(1);
  });
});
