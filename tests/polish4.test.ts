// Tests for polish step 4: the music tempo follows the rate, and the most natural voice is chosen.
import { describe, expect, it } from 'vitest';
import { barSeconds } from '../src/audio/beat';
import { bestVoice } from '../src/audio/voice';

const v = (name: string, lang: string, localService: boolean) => ({ name, lang, localService, default: false, voiceURI: name }) as SpeechSynthesisVoice;

describe('rowing music tempo', () => {
  it('plays one bar per stroke, so the kick lands on every catch', () => {
    expect(barSeconds(20)).toBeCloseTo(3);
    expect(barSeconds(30)).toBeCloseTo(2);
  });
  it('stays in a musical range for odd rates', () => {
    expect(barSeconds(5)).toBeCloseTo(60 / 14);
    expect(barSeconds(60)).toBeCloseTo(60 / 40);
  });
});

describe('best voice', () => {
  const voices = [
    v('Microsoft David - English (United States)', 'en-US', true),
    v('Microsoft Hazel - English (United Kingdom)', 'en-GB', true),
    v('Microsoft Ryan Online (Natural) - English (United Kingdom)', 'en-GB', false),
    v('Microsoft Pernille Online (Natural) - Norwegian', 'nb-NO', false),
  ];
  it('picks a natural English voice when online', () => {
    expect(bestVoice(voices, true)?.name).toContain('Ryan Online (Natural)');
  });
  it('never picks a voice that needs the internet when offline', () => {
    expect(bestVoice(voices, false)?.name).toContain('Hazel');
  });
  it('returns nothing when there is no English voice', () => {
    expect(bestVoice([v('Pernille', 'nb-NO', true)], true)).toBeUndefined();
  });
});
