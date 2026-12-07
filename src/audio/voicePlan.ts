// How a voice call is played: as recorded clips where we have them, and the computer voice only for
// what was never recorded (players' names). Kept apart from the player so it can be tested.
import { voiceKey, voiceSegments } from './voiceKey';

export type VoicePart = { kind: 'clip'; file: string; text: string } | { kind: 'tts'; text: string };

/**
 * The whole line if it was recorded as one; otherwise the longest recorded runs of sentences from the
 * start ("Bonus round! Double points!" then "Hold the Line! Set your split…"), and the computer voice
 * for any sentence that has no recording.
 */
export function planVoice(text: string, index: Record<string, string> | undefined): VoicePart[] {
  if (!index) return [{ kind: 'tts', text }];
  const whole = index[voiceKey(text)];
  if (whole) return [{ kind: 'clip', file: whole, text }];
  const segs = voiceSegments(text);
  const parts: VoicePart[] = [];
  let i = 0;
  while (i < segs.length) {
    let found = 0;
    for (let j = segs.length; j > i; j--) {
      const file = index[voiceKey(segs.slice(i, j).join(' '))];
      if (file) {
        parts.push({ kind: 'clip', file, text: segs.slice(i, j).join(' ') });
        found = j - i;
        break;
      }
    }
    if (!found) {
      // Join neighbouring unrecorded sentences into one computer-voice call.
      const last = parts[parts.length - 1];
      if (last?.kind === 'tts') last.text += ` ${segs[i]}`;
      else parts.push({ kind: 'tts', text: segs[i] });
      found = 1;
    }
    i += found;
  }
  return parts;
}
