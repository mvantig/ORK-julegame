// "Stroke rate" setting: show and score exactly what the PM5 shows (default), or our instant rate.
import { afterEach, describe, expect, it } from 'vitest';
import { hexToDataView } from '../src/erg/pm5/parser';
import { Pm5Decoder } from '../src/erg/pm5/decoder';
import { rateOf, setRateSource } from '../src/game/rounds/common';
import { GameMachine } from '../src/game/machine';
import type { StrokeEvent } from '../src/erg/types';
import { hex, status1, stroke, stroke2 } from './pm5Encode';

const dv = (b: number[]) => hexToDataView(hex(b));
const ev = (instRate: number, monitorRate?: number) => ({ instRate, monitorRate }) as StrokeEvent;

afterEach(() => setRateSource('pm5'));

describe('which rate is shown and scored', () => {
  it('uses the PM5 rate by default, and the instant rate when chosen', () => {
    const g = new GameMachine();
    expect(g.settings.rateSource).toBe('pm5');
    expect(rateOf(ev(24.4, 21))).toBe(21);
    g.updateSettings({ rateSource: 'instant' });
    expect(rateOf(ev(24.4, 21))).toBe(24);
  });

  it('falls back to the stroke rate when the PM5 has not sent its rate yet', () => {
    setRateSource('pm5');
    expect(rateOf(ev(19.6))).toBe(20);
  });
});

describe('PM5 decoder waiting for the monitor rate', () => {
  it('holds a stroke until the next status packet, so it carries the rate the PM5 now shows', () => {
    const strokes: StrokeEvent[] = [];
    const d = new Pm5Decoder(1, () => {}, (e) => strokes.push(e));
    d.waitForStatus = true;
    d.handle('0032', dv(status1({ elapsedCs: 1, rate: 20, paceCs: 12000 })), 0);
    d.handle('0035', dv(stroke({ elapsedCs: 100, driveCs: 90, recCs: 160, count: 5 })), 1000);
    d.handle('0036', dv(stroke2({ elapsedCs: 100, powerW: 180, count: 5 })), 1040);
    expect(strokes).toHaveLength(0);
    d.handle('0032', dv(status1({ elapsedCs: 2, rate: 22, paceCs: 12000 })), 1200);
    expect(strokes).toHaveLength(1);
    expect(strokes[0].monitorRate).toBe(22);
  });

  it('does not wait longer than 600 ms if no status packet comes', () => {
    const strokes: StrokeEvent[] = [];
    const d = new Pm5Decoder(1, () => {}, (e) => strokes.push(e));
    d.waitForStatus = true;
    d.handle('0032', dv(status1({ elapsedCs: 1, rate: 20, paceCs: 12000 })), 0);
    d.handle('0035', dv(stroke({ elapsedCs: 100, driveCs: 90, recCs: 160, count: 5 })), 1000);
    d.handle('0036', dv(stroke2({ elapsedCs: 100, powerW: 180, count: 5 })), 1040);
    d.tick(1500);
    expect(strokes).toHaveLength(0);
    d.tick(1600);
    expect(strokes).toHaveLength(1);
    expect(strokes[0].monitorRate).toBe(20);
  });
});

describe('Micro Mayhem and the PM5 rate', () => {
  it('asks the PM5s not to wait for status packets during Micro Mayhem only', async () => {
    const { GameMachine } = await import('../src/game/machine');
    const g = new GameMachine({ settings: { rateSource: 'pm5' } });
    expect(g.ergRateSource).toBe('pm5');
    g.round = { id: 'microMayhem' } as never;
    expect(g.ergRateSource).toBe('instant');
    g.round = { id: 'hitTheRate' } as never;
    expect(g.ergRateSource).toBe('pm5');
  });
});
