import { ANCHORS, barOffset, LOOP_BARS, lobbyLoopName, nearestAnchor, raceLoopName } from '../src/audio/music';
import { sliderGain } from '../src/audio/mixer';
import { DEFAULT_SETTINGS } from '../src/game/machine';

const FILES = Object.keys(import.meta.glob('../src/assets/music/*.ogg'));
const existsSync = (path: string) => FILES.includes(`../${path}`);

describe('recorded music', () => {
  it('has a race loop for every recorded rate, in both styles, and both lobby loops', () => {
    for (const a of ANCHORS) for (const s of ['christmas', 'normal'] as const) {
      expect(existsSync(`src/assets/music/${raceLoopName(a, s)}.ogg`)).toBe(true);
    }
    expect(existsSync(`src/assets/music/${lobbyLoopName('christmas')}.ogg`)).toBe(true);
    expect(existsSync(`src/assets/music/${lobbyLoopName('normal')}.ogg`)).toBe(true);
  });

  it('picks a recording within about 6% of any rate the game can call', () => {
    for (let r = 15; r <= 39; r += 0.5) {
      expect(Math.abs(r / nearestAnchor(r) - 1)).toBeLessThanOrEqual(0.0625);
    }
  });

  it('keeps the tune going on the same bar when the recording changes', () => {
    expect(barOffset(0, 24)).toBe(0);
    expect(barOffset(3, 24)).toBeCloseTo(7.5);
    expect(barOffset(3 + LOOP_BARS, 30)).toBeCloseTo(6);
  });
});

describe('music and effects settings', () => {
  it('defaults: both on, 80%, Christmas music', () => {
    expect(DEFAULT_SETTINGS).toMatchObject({ musicOn: true, sfxOn: true, musicVolume: 80, sfxVolume: 80, musicStyle: 'christmas' });
  });
  it('volume slider: 0 is silent, 80% is the normal level, 100% is louder', () => {
    expect(sliderGain(0)).toBe(0);
    expect(sliderGain(0.8)).toBeCloseTo(1);
    expect(sliderGain(1)).toBeGreaterThan(1.5);
  });
});
