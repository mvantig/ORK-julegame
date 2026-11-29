// Quiz Row: a Christmas or rowing question with 4 answers, each next to a rate (18, 22, 26, 30).
// Row the rate of your answer! At the end of each question your answer is the rate of your last two
// strokes (the nearest answer, within 2 spm). Then the right answer is shown for 3 seconds.
// Each question is worth an equal part of 1000: 60% for the right answer, up to 40% for getting
// there fast. The fastest right answer on each question gets +50.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { QUIZ, type QuizQuestion } from '../quiz';
import { withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType, RoundVisual } from '../types';
import { isFresh, rateOf, shuffle } from './common';

interface Asked {
  question: string;
  answers: string[];    // shown order; answer i goes with rate i
  correct: number;      // index into answers
}

/** The answer a rate points at: the nearest answer rate, if within band spm. */
export function answerFor(rate: number | undefined, rates: number[], band: number): number | null {
  if (rate === undefined) return null;
  let best: number | null = null;
  rates.forEach((r, i) => {
    if (Math.abs(rate - r) <= band && (best === null || Math.abs(rate - r) < Math.abs(rate - rates[best]))) best = i;
  });
  return best;
}

// Questions already asked in this browser session, so a game does not repeat one too soon.
let recent: number[] = [];

function pickQuestions(n: number, rng: () => number): QuizQuestion[] {
  let free = QUIZ.map((_, i) => i).filter((i) => !recent.includes(i));
  if (free.length < n) {
    recent = [];
    free = QUIZ.map((_, i) => i);
  }
  const picked = shuffle(free, rng).slice(0, n);
  recent.push(...picked);
  return picked.map((i) => QUIZ[i]);
}

export function createQuizRow(opts: Partial<RoundOptions> & { questions?: QuizQuestion[] } = {}): RoundType {
  const cfg = config.rounds.quizRow;
  const count = opts.questions?.length ?? cfg.questions[opts.length ?? 'normal'] ?? cfg.questions.normal;
  let ctx: RoundContext;
  let nowMs = 0;
  let asked: Asked[] = [];
  let shown = -1;
  let revealed = -1;
  const strokes: Record<number, { t: number; rate: number }[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};
  // What each bot will answer, per question (bots are right about two times in three).
  const botPick: Record<number, number[]> = {};

  const qMs = () => (ctx.durationS * 1000) / count;
  const answerMs = () => qMs() * (cfg.answerS / (cfg.answerS + cfg.revealS));
  const qIndex = (tMs: number) => Math.max(0, Math.min(count - 1, Math.floor((tMs - ctx.startMs) / qMs())));
  const qStart = (i: number) => ctx.startMs + i * qMs();
  const inReveal = (tMs: number) => tMs - qStart(qIndex(tMs)) >= answerMs();

  /** The answer, its time to the first stroke at the right rate, for one slot and question. */
  const answerOf = (slot: Slot, i: number) => {
    const from = qStart(i);
    const to = from + answerMs();
    const ss = (strokes[slot] ?? []).filter((s) => s.t >= from && s.t < to);
    const tail = ss.slice(-2);
    const rate = tail.length ? tail.reduce((a, s) => a + s.rate, 0) / tail.length : undefined;
    const pick = answerFor(rate, cfg.rates, cfg.answerBand);
    // The first stroke that picks the right answer (same mapping as the final answer).
    const first = ss.find((s) => answerFor(s.rate, cfg.rates, cfg.answerBand) === asked[i].correct);
    return { pick, firstS: first ? (first.t - from) / 1000 : null, strokes: ss.length };
  };
  const questionPoints = (slot: Slot, i: number) => {
    const a = answerOf(slot, i);
    if (a.pick !== asked[i].correct) return { ...a, right: false, points: 0 };
    const speed = a.firstS === null ? 0 : Math.max(0, 1 - a.firstS / (answerMs() / 1000));
    let points = Math.round((1000 / count) * (0.6 + 0.4 * speed));
    if (fastestRight(i) === slot) points += cfg.fastestBonus;
    return { ...a, right: true, points };
  };
  const fastestRight = (i: number): Slot | null => {
    let best: Slot | null = null;
    let bestS = Infinity;
    for (const s of ctx.slots) {
      const a = answerOf(s, i);
      if (a.pick === asked[i].correct && a.firstS !== null && a.firstS < bestS) {
        best = s;
        bestS = a.firstS;
      }
    }
    return best;
  };

  return {
    id: 'quizRow',
    name: t.quizRow.name,
    rule: t.quizRow.rule,
    icon: '❓',
    durationS: count * (cfg.answerS + cfg.revealS),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      const qs = opts.questions ?? pickQuestions(count, c.rng);
      asked = qs.map((q) => {
        const order = shuffle([0, 1, 2, 3], c.rng);
        return { question: q.q, answers: order.map((k) => q.a[k]), correct: order.indexOf(0) };
      });
      for (const s of c.slots) {
        strokes[s] = [];
        botPick[s] = asked.map((a) => (c.rng() < 0.67 ? a.correct : Math.floor(c.rng() * 4)));
      }
      shown = 0;
      c.emit({ kind: 'voice', text: asked[0].question, interrupt: true });
    },

    onStroke(e) {
      if (!strokes[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      strokes[e.slot].push({ t: e.t, rate: rateOf(e) });
    },

    onTick(now) {
      nowMs = now;
      const i = qIndex(now);
      if (inReveal(now) && revealed < i) {
        revealed = i;
        const anyRight = ctx.slots.some((s) => answerOf(s, i).pick === asked[i].correct);
        ctx.emit({ kind: 'sfx', name: anyRight ? 'bells' : 'beep' });
        ctx.emit({ kind: 'voice', text: t.voice.quizAnswer(asked[i].answers[asked[i].correct]), interrupt: true });
      } else if (!inReveal(now) && shown < i) {
        shown = i;
        ctx.emit({ kind: 'sfx', name: 'tick' });
        ctx.emit({ kind: 'voice', text: asked[i].question, interrupt: true });
      }
    },

    call() {
      if (!ctx) return t.quizRow.call(1, count, cfg.answerS);
      const i = qIndex(nowMs);
      if (inReveal(nowMs)) return t.quizRow.reveal(String.fromCharCode(65 + asked[i].correct));
      const left = Math.ceil((qStart(i) + answerMs() - nowMs) / 1000);
      return t.quizRow.call(i + 1, count, left);
    },

    intent(slot: Slot) {
      const i = ctx ? qIndex(nowMs) : 0;
      const pick = botPick[slot]?.[i] ?? 1;
      return { targetRate: cfg.rates[pick] };
    },

    visual(): RoundVisual | undefined {
      if (!ctx) return undefined;
      const i = qIndex(nowMs);
      return {
        kind: 'quiz',
        question: asked[i].question,
        answers: asked[i].answers.map((text, k) => ({ text, rate: cfg.rates[k] })),
        reveal: inReveal(nowMs) ? asked[i].correct : null,
      };
    },

    liveView(slot: Slot): LaneView {
      const i = qIndex(nowMs);
      const e = last[slot];
      const rate = isFresh(e, nowMs) ? rateOf(e) : undefined;
      let points = 0;
      for (let k = 0; k < i; k++) points += questionPoints(slot, k).points;
      const reveal = inReveal(nowMs);
      if (reveal) points += questionPoints(slot, i).points;
      // While answering: show which answer your rate points at. At the reveal: right or wrong.
      const pick = reveal ? answerOf(slot, i).pick : answerFor(rate, cfg.rates, cfg.answerBand);
      const right = pick === asked[i].correct;
      return {
        rate,
        status: rate === undefined && !reveal ? 'idle' : reveal ? (right ? 'on' : 'off') : pick !== null ? 'close' : 'off',
        badge: pick !== null ? t.quizRow.pick(String.fromCharCode(65 + pick), reveal ? right : null) : undefined,
        points,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const qs = asked.map((_, i) => questionPoints(slot, i));
        const right = qs.filter((q) => q.right).length;
        const times = qs.filter((q) => q.right && q.firstS !== null).map((q) => q.firstS as number);
        perSlot[slot] = {
          points: withParticipation(qs.reduce((a, q) => a + q.points, 0), strokes[slot].length),
          hit: right >= Math.ceil(count / 2),
          reactionS: times.length ? times.reduce((a, b) => a + b, 0) / times.length : null,
          hitShare: right / count,
          strokes: strokes[slot].length,
          note: t.quizRow.note(right, count),
        };
      }
      return { roundId: 'quizRow', perSlot };
    },
  };
}
