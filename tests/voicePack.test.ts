// The recorded announcer: every call the game makes has a recording (only players' names fall back
// to the computer voice), for both recorded voices, in every event and at every crew size.
import { describe, expect, it } from 'vitest';
import { GameMachine, DEFAULT_SETTINGS } from '../src/game/machine';
import { OBJECTIVES } from '../src/game/rounds';
import { seededRng } from '../src/game/rng';
import { planVoice } from '../src/audio/voicePlan';
import { voiceKey, voiceSegments } from '../src/audio/voiceKey';
import { allVoiceLines } from '../tools/audio/voiceLines';
import { t } from '../src/i18n';

const INDEXES = import.meta.glob('../src/assets/voice/*/index.json', { import: 'default', eager: true }) as Record<string, Record<string, string>>;
const FILES = Object.keys(import.meta.glob('../src/assets/voice/*/*.ogg'));
const PACKS = ['santa', 'announcer'];
const index = (p: string) => INDEXES[`../src/assets/voice/${p}/index.json`];

/** Every voice call of a short game with bots, all events, n ergs. */
function callsOfAGame(n: number, ids: string[], bonus: boolean): string[] {
  const g = new GameMachine({
    fast: true, rng: seededRng(n), settings: { warmup: true, order: 'mine', myItems: ids, finalDouble: bonus, teamCup: true },
    initialSlots: Array.from({ length: n }, (_, i) => ({ mode: 'bot' as const, joined: true, names: `Rower${i + 1}` })),
  });
  const said: string[] = [];
  g.tick(0);
  g.press('space');
  g.press('space');
  g.press('space');
  for (let now = 0; now < 3_600_000 && g.phase !== 'podium'; now += 100) {
    g.tick(now);
    for (const e of g.drainEffects()) if (e.kind === 'voice') said.push(e.text);
  }
  for (let now = 3_600_000; now < 3_700_000; now += 100) {
    g.tick(now);
    for (const e of g.drainEffects()) if (e.kind === 'voice') said.push(e.text);
  }
  return said;
}

describe('recorded voices', () => {
  it('Santa is the default voice', () => {
    expect(DEFAULT_SETTINGS.voicePack).toBe('santa');
  });

  for (const p of PACKS) {
    it(`${p}: has a recording for every line the game can say, and every file exists`, () => {
      const idx = index(p);
      expect(idx).toBeTruthy();
      const missing = allVoiceLines().filter((l) => !idx[voiceKey(l)]);
      expect(missing).toEqual([]);
      for (const f of Object.values(idx)) expect(FILES).toContain(`../src/assets/voice/${p}/${f}`);
    });
  }

  it('keys ignore punctuation and spell numbers like the voice does', () => {
    expect(voiceKey('Rate 24... GO!')).toBe(voiceKey('Rate twenty-four... GO!'));
    expect(voiceKey('Which day is "lille julaften"?')).toBe('which day is lille julaften');
    expect(voiceSegments('Anna! You win! Merry Christmas!')).toEqual(['Anna!', 'You win!', 'Merry Christmas!']);
  });

  it('a winner\'s name is the only part said by the computer voice', () => {
    const plan = planVoice(t.voice.winner('Anna & Bob'), index('santa'));
    expect(plan.map((p) => p.kind)).toEqual(['tts', 'clip']);
    expect(plan[0].text).toBe('Anna & Bob!');
  });

  it('with no recordings everything goes to the computer voice', () => {
    expect(planVoice('Rate twenty... GO!', undefined)).toEqual([{ kind: 'tts', text: 'Rate twenty... GO!' }]);
  });

  for (const n of [1, 2, 4, 8]) {
    it(`a whole game with ${n} erg${n > 1 ? 's' : ''} and every event needs the computer voice only for names`, () => {
      const ids = OBJECTIVES.map((o) => o.id);
      const said = [...callsOfAGame(n, ids.slice(0, 12), true), ...callsOfAGame(n, ids.slice(12), true)];
      expect(said.length).toBeGreaterThan(30);
      for (const p of PACKS) {
        const spoken = said.flatMap((s) => planVoice(s, index(p))).filter((x) => x.kind === 'tts').map((x) => x.text);
        expect(spoken.filter((s) => !/Rower\d/.test(s))).toEqual([]);
      }
    });
  }
});
