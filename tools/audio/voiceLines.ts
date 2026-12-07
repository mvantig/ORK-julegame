// Every line the game's announcer can say, for recording (tools/audio/voice.py) and for the test
// that checks nothing is missing (tests/voicePack.test.ts). Names typed by players are the only part
// that is never recorded: the game says those with the computer voice.
import { t } from '../../src/i18n';
import { numberWords } from '../../src/game/words';
import { QUIZ } from '../../src/game/quiz';
import { OBJECTIVES, createRound } from '../../src/game/rounds';
import { voiceKey, voiceSegments } from '../../src/audio/voiceKey';

/** Rates the calls can use: every rate in the game's settings is between these. */
const RATES = Array.from({ length: 34 - 16 + 1 }, (_, i) => 16 + i);

export function allVoiceLines(): string[] {
  const v = t.voice;
  const out: string[] = [];
  const add = (...s: string[]) => out.push(...s);

  add(v.welcome, v.hitTheRateIntro, v.sniper, v.easy, v.ghost, v.setSplit, v.holdLine, v.steady, v.derby,
    v.derbySprint, v.cookies, v.powerTen, v.snowballReached, v.pauseDrill, v.warmup, v.warmupPairs,
    v.warmupSwap, v.sleigh, v.sleighSwap, v.timeUp, v.newBest, v.leaderboard, v.podium);
  for (const c of ['strong', 'technique', 'steady']) add(v.chunk(c));
  for (const l of ['light', 'half', 'full']) add(v.pressure(l));
  for (const l of ['soft', 'normal', 'big']) add(v.throwLevel(l));
  for (let n = 1; n <= 12; n++) add(v.cupFull(n));
  for (let p = 100; p <= 130; p += 5) add(v.snowball(p));
  for (const r of RATES) {
    const w = numberWords(r);
    add(v.rateGo(w), v.ladderStep(true, w), v.ladderStep(false, w), v.freezeRow(w), v.ghostRate(r), v.ghostChange(r),
      v.ratio(w), v.glide(w), v.blind(w), v.settle(w), v.twoInTwo(true, w), v.twoInTwo(false, w), v.tug(w), v.king(w),
      v.powerSettle(w));
  }
  // The winner: the name is said by the computer voice, the rest is recorded.
  add(voiceSegments(v.winner('NAME')).filter((s) => !s.includes('NAME')).join(' '));
  // Quiz Row: every question and its answer.
  for (const q of QUIZ) add(q.q, v.quizAnswer(q.a[0]));
  // Micro Mayhem: every call, with "Speed up!" and the team call in front.
  const mm = t.microMayhem;
  add(mm.intro, mm.teamWin);
  // "Speed up!" and the team call are their own recordings, played just before the word.
  add(mm.speedUp, mm.teamVoice, ...Object.values(mm.voice));
  // The intro of every event. In a bonus round "Bonus round! Double points!" is played first.
  add(t.bonus.voice.trim());
  for (const o of OBJECTIVES) {
    const r = createRound(o.id);
    add(`${r.name}! ${r.rule}`);
  }
  // Settings: the test call.
  add(t.preflight.voiceTestText);

  const seen = new Set<string>();
  return out.filter((s) => {
    const k = voiceKey(s);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

