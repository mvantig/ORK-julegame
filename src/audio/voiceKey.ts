// A recorded voice line is found by its text. Both the recording script and the game turn a line
// into the same plain "key": lower case, numbers as words, no punctuation. So "Rate 24... GO!" and
// "Rate twenty-four... GO!" find the same recording.
import { numberWords } from '../game/words';

export function voiceKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\d+/g, (m) => ` ${numberWords(Number(m))} `)
    .replace(/[’`]/g, "'")
    .replace(/[^a-z0-9']+/g, ' ')
    .replace(/(^| )'+|'+( |$)/g, ' ')
    .trim()
    .replace(/ +/g, ' ');
}

/**
 * A line in sentences, so a line with a name in it ("Anna! You win! Merry Christmas!") can still play
 * the recorded parts and say only the name with the computer voice.
 */
export function voiceSegments(text: string): string[] {
  return text
    .split(/(?<=[.!?…:])\s+/)
    .map((s) => s.trim())
    .filter((s) => voiceKey(s) !== '');
}
