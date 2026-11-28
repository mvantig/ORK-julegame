import { describe, expect, it } from 'vitest';
import { parseUrlFlags } from '../src/config';
import { numberWords } from '../src/game/words';
import { formatSplit, splitFromWatts, wattsFromSplit } from '../src/erg/physics';

describe('url flags', () => {
  it('reads ?sim=all, ?sim=2,3,4, fast and debug', () => {
    expect(parseUrlFlags('?sim=all').simSlots).toEqual([1, 2, 3, 4]);
    expect(parseUrlFlags('?sim=2,3,4&fast=1').simSlots).toEqual([2, 3, 4]);
    expect(parseUrlFlags('?sim=2,3,4&fast=1').fast).toBe(true);
    expect(parseUrlFlags('?debug=1').debug).toBe(true);
    expect(parseUrlFlags('').simSlots).toEqual([]);
  });
});

describe('helpers', () => {
  it('says numbers as words', () => {
    expect(numberWords(22)).toBe('twenty-two');
    expect(numberWords(20)).toBe('twenty');
    expect(numberWords(18)).toBe('eighteen');
  });
  it('power and split agree (2:00 is about 203 W)', () => {
    expect(Math.round(wattsFromSplit(120))).toBe(203);
    expect(splitFromWatts(wattsFromSplit(125))).toBeCloseTo(125);
    expect(formatSplit(125.34)).toBe('2:05.3');
    expect(formatSplit(undefined)).toBe('–:––');
  });
});
