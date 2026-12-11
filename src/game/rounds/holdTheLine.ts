// Hold the Line: set a split in the first 15 seconds, then hold it for the rest. Points for no fade.
// The split you set is locked at the end of the set phase (the middle value of your strokes there),
// but never slower than your own warm-up split. After the lock, each stroke counts when it is no
// slower than the locked split (+1 s on Normal, +2 s Easy, +0.5 s Hard). Faster is fine.
// Points like Split Sniper: share of good strokes (up to 800) + 50 per 5 in a row (up to 200).

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { median } from '../baseline';
import { sniperPoints, withParticipation } from '../scoring';
import { tunerHint } from '../gauge';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS, runAtEnd } from './common';

/** The split to hold: what you set, but never slower than your warm-up split. */
export function lockedSplit(setPaces: number[], baselineSplit: number): number {
  const set = median(setPaces) ?? baselineSplit;
  return Math.round(Math.min(set, baselineSplit) * 10) / 10;
}

export function createHoldTheLine(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.holdTheLine;
  let ctx: RoundContext;
  const scoringSeconds = () => ctx.durationS - cfg.setS * ctx.timeScale;
  let nowMs = 0;
  let lockedVoice = false;
  const setPaces: Record<number, number[]> = {};
  const locked: Record<number, number | undefined> = {};
  const on: Record<number, boolean[]> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const lockMs = () => ctx.startMs + cfg.setS * 1000 * ctx.timeScale;
  // Only the second half of the set phase counts towards the split you set (time to get going first).
  const setFromMs = () => ctx.startMs + (cfg.setS / 2) * 1000 * ctx.timeScale;
  const lockAll = () => {
    for (const s of ctx.slots) if (locked[s] === undefined) locked[s] = lockedSplit(setPaces[s], ctx.baselines[s].splitS500);
  };
  const gaugeFor = (slot: Slot, pace: number | undefined): Gauge => ({
    kind: 'split', value: pace, target: locked[slot]!, tolerance: ctx.tolerance, closeBand: 1.5, span: 6, atLeast: true,
  });

  return {
    id: 'holdTheLine',
    name: t.holdTheLine.name,
    rule: t.holdTheLine.rule,
    icon: '🕯️',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      for (const s of c.slots) {
        setPaces[s] = [];
        on[s] = [];
      }
      c.emit({ kind: 'voice', text: t.voice.setSplit, interrupt: true });
    },

    onStroke(e) {
      if (!on[e.slot]) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs || !e.paceS500) return;
      if (e.t < lockMs()) {
        if (e.t >= setFromMs()) setPaces[e.slot].push(e.paceS500);
        return;
      }
      lockAll();
      on[e.slot].push(tunerHint(gaugeFor(e.slot, e.paceS500)).cls === 'on');
    },

    onTick(now) {
      nowMs = now;
      if (now >= lockMs() && !lockedVoice) {
        lockedVoice = true;
        lockAll();
        ctx.emit({ kind: 'voice', text: t.voice.holdLine, interrupt: true });
        ctx.emit({ kind: 'sfx', name: 'chime' });
      }
    },

    call() {
      if (!ctx || nowMs < lockMs()) {
        const left = ctx ? Math.ceil((lockMs() - nowMs) / 1000) : cfg.setS;
        return t.holdTheLine.callSet(left);
      }
      return t.holdTheLine.call;
    },

    intent() {
      return { targetRate: 24, pressure: 1.1 };
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const pace = isFresh(e, nowMs) ? e.paceS500 : undefined;
      const setting = nowMs < lockMs();
      const gauge = setting ? undefined : gaugeFor(slot, pace);
      const elapsed = Math.min(ctx.durationS, (nowMs - ctx.startMs) / 1000);
      const active = Math.max(0, elapsed - (ctx.durationS - scoringSeconds()));
      const sc = sniperPoints(on[slot] ?? [], active);
      const holdMs = ctx.startMs + ctx.durationS * 1000 - lockMs();
      const progress = setting ? 0 : Math.min(1, (nowMs - lockMs()) / Math.max(1, holdMs));
      const run = runAtEnd(on[slot] ?? []);
      return {
        paceS500: pace,
        status: pace === undefined ? 'idle' : gauge ? tunerHint(gauge).cls : 'close',
        big: { kind: 'split', value: pace },
        badge: run >= 3 ? t.holdTheLine.candle(run) : undefined,
        points: Math.round(sc.points * progress),
        gauge,
      };
    },

    result(): RoundResult {
      lockAll();
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const sc = sniperPoints(on[slot], scoringSeconds());
        perSlot[slot] = {
          points: withParticipation(sc.points, on[slot].length + setPaces[slot].length),
          hit: sc.share >= 0.5,
          reactionS: null,
          hitShare: sc.share,
          strokes: on[slot].length,
          note: on[slot].length ? t.holdTheLine.note(locked[slot]!, sc.share) : undefined,
        };
      }
      return { roundId: 'holdTheLine', perSlot };
    },
  };
}
