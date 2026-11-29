import { describe, expect, it } from 'vitest';
import {
  hexToDataView, instRateFrom, parseAdditionalStatus1, parseAdditionalStrokeData, parseGeneralStatus, parseStrokeData,
} from '../src/erg/pm5/parser';
import { Pm5Decoder } from '../src/erg/pm5/decoder';
import { replay, type Recording } from '../src/erg/pm5/recorder';
import { PM5 } from '../src/erg/pm5/uuids';
import type { StrokeEvent } from '../src/erg/types';
import { generalStatus, hex, status1, stroke, stroke2 } from './pm5Encode';
import synthetic from './fixtures/pm5-synthetic.json';

const dv = (b: number[]) => hexToDataView(hex(b));

describe('PM5 UUIDs', () => {
  it('use the Concept2 base UUID in lowercase', () => {
    expect(PM5.ROWING_SERVICE).toBe('ce060030-43e5-11e4-916c-0800200c9a66');
    expect(PM5.STROKE_DATA).toBe('ce060035-43e5-11e4-916c-0800200c9a66');
  });
});

describe('PM5 parser (byte fixtures)', () => {
  it('0x0031 general status', () => {
    const g = parseGeneralStatus(dv(generalStatus({ elapsedCs: 0x01e240, distanceDm: 5003, strokeState: 4, drag: 118 })))!;
    expect(g.elapsedS).toBeCloseTo(1234.56);
    expect(g.distanceM).toBeCloseTo(500.3);
    expect(g.strokeState).toBe(4);
    expect(g.rowingState).toBe(1);
    expect(g.dragFactor).toBe(118);
    expect(g.totalWorkDistanceM).toBe(1234);
  });

  it('0x0032 additional status 1: rate, pace, heart rate 255 = none', () => {
    const a = parseAdditionalStatus1(dv(status1({ elapsedCs: 500, rate: 24, paceCs: 12345 })))!;
    expect(a.strokeRate).toBe(24);
    expect(a.paceS500).toBeCloseTo(123.45);
    expect(a.heartRate).toBeUndefined();
    expect(a.speedMps).toBeCloseTo(4.167);
    expect(parseAdditionalStatus1(dv(status1({ elapsedCs: 1, rate: 20, paceCs: 0, hr: 142 })))!.heartRate).toBe(142);
  });

  it('pace 0 means not rowing', () => {
    expect(parseAdditionalStatus1(dv(status1({ elapsedCs: 1, rate: 0, paceCs: 0 })))!.paceS500).toBeUndefined();
  });

  it('0x0035 stroke data: drive, recovery, stroke count', () => {
    const s = parseStrokeData(dv(stroke({ elapsedCs: 1000, driveCs: 90, recCs: 160, count: 300 })))!;
    expect(s.driveTimeS).toBeCloseTo(0.9);
    expect(s.recoveryTimeS).toBeCloseTo(1.6);
    expect(s.strokeCount).toBe(300);
    expect(s.driveLengthM).toBeCloseTo(1.4);
    expect(s.peakDriveForceLbf).toBeCloseTo(250);
    expect(s.workPerStrokeJ).toBeCloseTo(300);
    expect(instRateFrom(s.driveTimeS, s.recoveryTimeS)).toBeCloseTo(24);
  });

  it('0x0036 additional stroke data: power and count; power 0 = not rowing', () => {
    const x = parseAdditionalStrokeData(dv(stroke2({ elapsedCs: 1000, powerW: 215, count: 300 })))!;
    expect(x.strokePowerW).toBe(215);
    expect(x.strokeCount).toBe(300);
    expect(parseAdditionalStrokeData(dv(stroke2({ elapsedCs: 1, powerW: 0, count: 1 })))!.strokePowerW).toBeUndefined();
  });

  it('too-short packets return null, extra trailing bytes are ignored', () => {
    expect(parseGeneralStatus(dv([1, 2, 3]))).toBeNull();
    expect(parseStrokeData(dv(stroke({ elapsedCs: 1, driveCs: 90, recCs: 160, count: 1 }).slice(0, 19)))).toBeNull();
    const long = [...stroke({ elapsedCs: 1, driveCs: 80, recCs: 170, count: 7 }), 0xaa, 0xbb, 0xcc];
    expect(parseStrokeData(dv(long))!.strokeCount).toBe(7);
  });
});

describe('PM5 decoder: two packets make one stroke', () => {
  const make = () => {
    const strokes: StrokeEvent[] = [];
    const d = new Pm5Decoder(1, () => {}, (e) => strokes.push(e));
    return { d, strokes };
  };

  it('fires once when 0x0035 and 0x0036 with the same stroke count have both arrived', () => {
    const { d, strokes } = make();
    d.handle('0035', dv(stroke({ elapsedCs: 100, driveCs: 90, recCs: 160, count: 5 })), 1000);
    expect(strokes).toHaveLength(0);
    d.handle('0036', dv(stroke2({ elapsedCs: 100, powerW: 180, count: 5 })), 1040);
    expect(strokes).toHaveLength(1);
    expect(strokes[0]).toMatchObject({ slot: 1, t: 1000, strokeCount: 5, powerW: 180 });
    expect(strokes[0].instRate).toBeCloseTo(24);
    // A repeated packet for the same stroke does not fire again.
    d.handle('0036', dv(stroke2({ elapsedCs: 100, powerW: 180, count: 5 })), 1060);
    expect(strokes).toHaveLength(1);
  });

  it('fires after 300 ms with what it has if the second packet never comes', () => {
    const { d, strokes } = make();
    d.handle('0032', dv(status1({ elapsedCs: 1, rate: 22, paceCs: 12000 })), 900);
    d.handle('0035', dv(stroke({ elapsedCs: 100, driveCs: 90, recCs: 160, count: 9 })), 1000);
    d.tick(1200);
    expect(strokes).toHaveLength(0);
    d.tick(1300);
    expect(strokes).toHaveLength(1);
    expect(strokes[0].powerW).toBe(203); // estimated from the 2:00 pace
    expect(strokes[0].monitorRate).toBe(22);
  });

  it('accepts the stroke count starting again after the PM5 resets', () => {
    const { d, strokes } = make();
    for (const c of [40, 41]) {
      d.handle('0035', dv(stroke({ elapsedCs: 1, driveCs: 90, recCs: 160, count: c })), c * 100);
      d.handle('0036', dv(stroke2({ elapsedCs: 1, powerW: 150, count: c })), c * 100 + 10);
    }
    d.handle('0035', dv(stroke({ elapsedCs: 1, driveCs: 90, recCs: 160, count: 1 })), 9000);
    d.handle('0036', dv(stroke2({ elapsedCs: 1, powerW: 150, count: 1 })), 9010);
    expect(strokes.map((s) => s.strokeCount)).toEqual([40, 41, 1]);
  });

  it('reacts within one stroke: instRate jumps while the PM5 average still lags', () => {
    const { d, strokes } = make();
    // Rowing at 20, the monitor says 20; then one stroke at 24.
    d.handle('0032', dv(status1({ elapsedCs: 1, rate: 20, paceCs: 13000 })), 0);
    d.handle('0035', dv(stroke({ elapsedCs: 1, driveCs: 100, recCs: 200, count: 1 })), 100);
    d.handle('0036', dv(stroke2({ elapsedCs: 1, powerW: 150, count: 1 })), 110);
    d.handle('0035', dv(stroke({ elapsedCs: 1, driveCs: 90, recCs: 160, count: 2 })), 2600);
    d.handle('0036', dv(stroke2({ elapsedCs: 1, powerW: 190, count: 2 })), 2610);
    expect(strokes[0].instRate).toBeCloseTo(20);
    expect(strokes[1].instRate).toBeCloseTo(24);
    expect(strokes[1].monitorRate).toBe(20);
  });

  it('counts bad packets instead of crashing', () => {
    const { d, strokes } = make();
    d.handle('0035', dv([1, 2]), 0);
    d.handle('0031', dv([]), 0);
    expect(strokes).toHaveLength(0);
    expect(d.stats.bad).toBe(2);
  });
});

describe('record & replay', () => {
  it('replays a recording through the decoder', () => {
    const { strokes, samples, stats } = replay(synthetic as Recording);
    expect(stats.bad).toBe(0);
    expect(strokes).toHaveLength(10);
    expect(samples.length).toBeGreaterThan(0);
    // The synthetic recording rows 5 strokes at 20 spm, then 5 at 26 spm.
    expect(Math.round(strokes[2].instRate)).toBe(20);
    expect(Math.round(strokes[7].instRate)).toBe(26);
    expect(strokes.every((s) => s.powerW > 0)).toBe(true);
  });
});

describe('every recording in tests/fixtures replays cleanly', () => {
  // Drop a real recording from the debug overlay (D → "Record PM5 packets") into tests/fixtures/
  // as pm5-<something>.json and it is checked here automatically.
  const files = import.meta.glob('./fixtures/pm5-*.json', { eager: true, import: 'default' });
  for (const [name, rec] of Object.entries(files)) {
    it(name, () => {
      const r = replay(rec as Recording);
      expect(r.stats.bad).toBe(0);
      expect(r.strokes.length).toBeGreaterThan(0);
      for (const s of r.strokes) {
        expect(s.instRate).toBeGreaterThan(10);
        expect(s.instRate).toBeLessThan(60);
      }
    });
  }
});
