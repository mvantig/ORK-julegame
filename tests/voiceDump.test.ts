// Writes the announcer's lines to a file for tools/audio/voice.py. Only runs when asked:
//   DUMP_VOICE=/tmp/voice-lines.json npx vitest run tests/voiceDump.test.ts
import { it } from 'vitest';
// @ts-expect-error: Node's own module (the game has no Node types; this file only runs in Vitest)
import { writeFileSync } from 'node:fs';
import { allVoiceLines } from '../tools/audio/voiceLines';
import { voiceKey } from '../src/audio/voiceKey';

declare const process: { env: Record<string, string | undefined> };

it.skipIf(!process.env.DUMP_VOICE)('dump voice lines', () => {
  const lines = allVoiceLines().map((text) => ({ key: voiceKey(text), text }));
  writeFileSync(process.env.DUMP_VOICE!, JSON.stringify(lines, null, 1));
});
