// Round type 2: Rate Ladder.
// Four steps, 20 → 22 → 24 → 26 (or a "surprise ladder" in random order), each called by voice.
// Each step is scored like Hit the Rate and is worth a quarter of the round (up to 250).

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { numberWords } from '../words';
import { livePoints, rateStatus, scoreRateStretch, withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, rateGauge, rateOf, shuffle } from './common';

export function createRateLadder(opts: Partial<RoundOptions> & { steps?: number[] } = {}): RoundType {
  const cfg = config.rounds.rateLadder;
  const stepS = lengthS(cfg.stepS, opts.length ?? 'normal');
  let steps = opts.steps ?? cfg.steps;
  let surprise = false;
  let ctx: RoundContext;
  let nowMs = 0;
  let calledStep = -1;
  const strokes: Record<number, { t: number; rate: number }[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};
  const scale = 1 / steps.length;

  const stepMs = () => (ctx.durationS * 1000) / steps.length;
  const stepIndex = (tMs: number) => Math.max(0, Math.min(steps.length - 1, Math.floor((tMs - ctx.startMs) / stepMs())));
  const stepStart = (i: number) => ctx.startMs + i * stepMs();
  const scoreStep = (slot: Slot, i: number) => {
    const from = stepStart(i);
    const to = from + stepMs();
    const ss = (strokes[slot] ?? []).filter((s) => s.t >= from && s.t < to);
    return scoreRateStretch(ss, from, steps[i], ctx.tolerance, Math.min(cfg.reactionZeroS, stepMs() / 1000), scale, Math.min(to, nowMs));
  };

  return {
    id: 'rateLadder',
    name: t.rateLadder.name,
    rule: t.rateLadder.rule,
    icon: '🪜',
    durationS: stepS * (opts.steps ?? cfg.steps).length,
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      // Half the time, a surprise ladder: same rates, random order.
      if (!opts.steps && c.rng() < 0.5) {
        steps = shuffle(cfg.steps, c.rng);
        surprise = true;
      }
      for (const s of c.slots) strokes[s] = [];
      calledStep = 0;
      c.emit({ kind: 'voice', text: t.voice.rateGo(numberWords(steps[0])), interrupt: true });
    },

    onStroke(e) {
      if (!strokes[e.slot]) return;
      last[e.slot] = e;
      if (e.t >= ctx.startMs) strokes[e.slot].push({ t: e.t, rate: rateOf(e) });
    },

    onTick(now) {
      nowMs = now;
      const i = stepIndex(now);
      if (i !== calledStep) {
        calledStep = i;
        const up = steps[i] > steps[i - 1];
        ctx.emit({ kind: 'voice', text: t.voice.ladderStep(up, numberWords(steps[i])), interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'tick' });
      }
    },

    call() {
      const i = ctx ? stepIndex(nowMs) : 0;
      return t.rateLadder.call(steps[i], i + 1, steps.length, surprise);
    },

    intent() {
      return { targetRate: steps[ctx ? stepIndex(nowMs) : 0] };
    },

    liveView(slot: Slot): LaneView {
      const i = stepIndex(nowMs);
      const target = steps[i];
      const e = last[slot];
      const rate = isFresh(e, nowMs) ? rateOf(e) : undefined;
      let points = 0;
      for (let k = 0; k < i; k++) points += scoreStep(slot, k).points;
      const cur = scoreStep(slot, i);
      points += livePoints(cur, nowMs, stepStart(i) + stepMs(), Math.min(cfg.reactionZeroS, stepMs() / 1000), scale);
      return {
        rate,
        status: rate !== undefined ? rateStatus(rate, target, ctx.tolerance, ctx.closeBand) : 'idle',
        badge: cur.reactionS !== null ? t.round.hitIn(cur.reactionS) : undefined,
        points,
        gauge: rateGauge(rate, target, ctx.tolerance, ctx.closeBand),
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const scores = steps.map((_, i) => scoreStep(slot, i));
        const pts = scores.reduce((a, s) => a + s.points, 0);
        const reactions = scores.map((s) => s.reactionS).filter((r): r is number => r !== null);
        const hits = scores.filter((s) => s.hit).length;
        perSlot[slot] = {
          points: withParticipation(pts, strokes[slot].length),
          hit: hits >= Math.ceil(steps.length / 2),
          reactionS: reactions.length ? reactions.reduce((a, b) => a + b, 0) / reactions.length : null,
          hitShare: scores.reduce((a, s) => a + s.holdShare, 0) / steps.length,
          strokes: strokes[slot].length,
          note: t.rateLadder.note(hits, steps.length),
        };
      }
      return { roundId: 'rateLadder', perSlot };
    },
  };
}
