// Round type 6: Chunk Club (90 s).
// Each player rows 10 strokes STRONG, 10 TECHNIQUE, 10 STEADY, counted on their OWN strokes.
//  - Strong: stroke power ≥ 115% of own warm-up power. 30 points per qualifying stroke.
//  - Technique: rate 18-20 with a slow slide (recovery ≥ 2x drive). 30 points per stroke.
//  - Steady: an even split over the 10 strokes, compared to own warm-up split. Up to 200.
// The first to finish all 30 strokes "correctly" (6+ good strokes in Strong and Technique) gets +200.

import type { Intent, Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { steadyPoints, withParticipation } from '../scoring';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, rateOf } from './common';

export type Chunk = 'strong' | 'technique' | 'steady' | 'done';
const CHUNKS: Chunk[] = ['strong', 'technique', 'steady'];

interface SlotChunks {
  strokes: StrokeEvent[];     // strokes after GO
  strong: number;             // qualifying strokes
  technique: number;
  steadySplits: number[];
  finishedAt: number | null;
}

export function createChunkClub(_opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.chunkClub;
  let ctx: RoundContext;
  let nowMs = 0;
  const st: Record<number, SlotChunks> = {};
  const last: Record<number, StrokeEvent | undefined> = {};
  const announced = new Set<Chunk>();
  let firstFinisher: Slot | null = null;

  // Easy difficulty is a little kinder (110% power, rate 17-21, ratio 1.8).
  const easy = () => ctx.tolerance >= 2;
  const strongShare = () => (easy() ? 1.1 : cfg.strongShare);
  const rateBand = (): [number, number] => (easy() ? [17, 21] : cfg.techniqueRate as [number, number]);
  const minRatio = () => (easy() ? 1.8 : cfg.techniqueRatio);

  // Strokes per chunk: 10, or fewer in fast test mode (?fast=1) so it can still be finished.
  // Points per stroke and the "correct" minimum scale with it, so the maximum stays 1000.
  const per = () => (ctx && ctx.timeScale < 1 ? Math.max(3, Math.round(cfg.strokesPerChunk * ctx.timeScale)) : cfg.strokesPerChunk);
  const pointsPerStroke = () => (cfg.pointsPerStroke * cfg.strokesPerChunk) / per();
  const correctMin = () => Math.ceil((cfg.correctMin * per()) / cfg.strokesPerChunk);

  const chunkOf = (slot: Slot): Chunk => {
    const n = st[slot]?.strokes.length ?? 0;
    return n >= 3 * per() ? 'done' : CHUNKS[Math.floor(n / per())];
  };
  const isStrong = (slot: Slot, e: StrokeEvent) => e.powerW >= strongShare() * ctx.baselines[slot].powerW;
  const isTechnique = (e: StrokeEvent) => {
    const r = rateOf(e);
    const [lo, hi] = rateBand();
    return r >= lo && r <= hi && e.driveTimeS > 0 && e.recoveryTimeS >= minRatio() * e.driveTimeS;
  };
  const pointsOf = (slot: Slot) => {
    const s = st[slot];
    if (!s) return 0;
    return (s.strong + s.technique) * pointsPerStroke() +
      steadyPoints(s.steadySplits, ctx.baselines[slot].splitS500, cfg.steadyMax) +
      (firstFinisher === slot ? cfg.finishBonus : 0);
  };

  return {
    id: 'chunkClub',
    name: t.chunkClub.name,
    rule: t.chunkClub.rule,
    icon: '💪',
    durationS: cfg.durationS,
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      for (const s of c.slots) st[s] = { strokes: [], strong: 0, technique: 0, steadySplits: [], finishedAt: null };
      announced.add('strong');
      c.emit({ kind: 'voice', text: t.voice.chunk('strong'), interrupt: true });
    },

    onStroke(e) {
      const s = st[e.slot];
      if (!s) return;
      last[e.slot] = e;
      if (e.t < ctx.startMs) return;
      const chunk = chunkOf(e.slot);
      if (chunk === 'done') return;
      s.strokes.push(e);
      if (chunk === 'strong' && isStrong(e.slot, e)) s.strong++;
      if (chunk === 'technique' && isTechnique(e)) s.technique++;
      if (chunk === 'steady' && e.paceS500) s.steadySplits.push(e.paceS500);
      const next = chunkOf(e.slot);
      if (next !== chunk) {
        ctx.emit({ kind: 'sfx', name: 'tick' });
        // The voice calls each chunk once, when the first player gets there; lanes show their own.
        if (next !== 'done' && !announced.has(next)) {
          announced.add(next);
          ctx.emit({ kind: 'voice', text: t.voice.chunk(next), interrupt: true });
        }
        if (next === 'done') {
          s.finishedAt = e.t;
          const correct = s.strong >= correctMin() && s.technique >= correctMin();
          if (correct && firstFinisher === null) {
            firstFinisher = e.slot;
            ctx.emit({ kind: 'sfx', name: 'bells' });
          }
        }
      }
    },

    onTick(now) {
      nowMs = now;
    },

    done() {
      // Everyone has rowed their 30 strokes: end 2 s after the last one finished.
      const fin = ctx.slots.map((s) => st[s].finishedAt);
      return fin.every((x) => x !== null) && nowMs - Math.max(...(fin as number[])) > 2000;
    },

    call() {
      return t.chunkClub.call;
    },

    intent(slot: Slot): Intent {
      if (!ctx) return {};
      switch (chunkOf(slot)) {
        case 'strong': return { targetRate: 24, pressure: 1.25 };
        case 'technique': return { targetRate: 19, ratio: 2.1 };
        case 'steady': return { targetRate: 22 };
        default: return { targetRate: 18, pressure: 0.6 };
      }
    },

    liveView(slot: Slot): LaneView {
      const e = last[slot];
      const fresh = isFresh(e, nowMs);
      const chunk = chunkOf(slot);
      const s = st[slot];
      const left = chunk === 'done' ? 0 : per() - (s.strokes.length % per());
      const b = ctx.baselines[slot];
      let gauge: Gauge | undefined;
      let on = false;
      if (chunk === 'strong') {
        const pct = fresh ? Math.round((e.powerW / b.powerW) * 100) : undefined;
        on = !!fresh && isStrong(slot, e);
        gauge = { kind: 'pressure', value: pct, target: Math.round(strongShare() * 100), tolerance: 0, closeBand: 10, span: 40, atLeast: true, label: `${Math.round(strongShare() * 100)}%` };
      } else if (chunk === 'technique') {
        // Technique needs BOTH the rate band and the slow slide. The bar shows whichever is wrong:
        // the rate first (outside 18-20 the slide cannot count), then the ratio.
        const ratio = fresh && e.driveTimeS > 0 ? Math.round((e.recoveryTimeS / e.driveTimeS) * 10) / 10 : undefined;
        const rate = fresh ? rateOf(e) : undefined;
        const [lo, hi] = rateBand();
        on = !!fresh && isTechnique(e);
        if (rate !== undefined && (rate < lo || rate > hi)) {
          const mid = (lo + hi) / 2;
          gauge = { kind: 'rate', value: rate, target: mid, tolerance: (hi - lo) / 2, closeBand: 1.5, span: 5, label: `${lo}-${hi}` };
        } else {
          gauge = { kind: 'ratio', value: ratio, target: minRatio(), tolerance: 0, closeBand: 0.3, span: 1.2, atLeast: true, label: `1:${minRatio()}` };
        }
      } else if (chunk === 'steady') {
        const splits = s.steadySplits;
        const target = splits.length ? splits.reduce((a, x) => a + x, 0) / splits.length : b.splitS500;
        on = !!fresh && !!e.paceS500 && Math.abs(e.paceS500 - target) <= 1.5;
        gauge = { kind: 'split', value: fresh ? e.paceS500 : undefined, target: Math.round(target * 10) / 10, tolerance: 1.5, closeBand: 1.5, span: 6 };
      }
      return {
        rate: fresh ? rateOf(e) : undefined,
        status: chunk === 'done' ? 'on' : !fresh ? 'idle' : on ? 'on' : 'off',
        big: {
          kind: 'text', text: t.chunkClub.chunks[chunk],
          // Keep the rate in sight: it matters for Technique and helps everywhere else.
          sub: chunk === 'done' ? undefined : t.chunkClub.left(left, fresh ? rateOf(e) : undefined),
        },
        badge: firstFinisher === slot ? t.chunkClub.first : undefined,
        points: pointsOf(slot),
        gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const s = st[slot];
        const good = s.strong + s.technique;
        perSlot[slot] = {
          points: withParticipation(pointsOf(slot), s.strokes.length),
          hit: good >= 2 * correctMin(),
          reactionS: null,
          hitShare: good / (2 * per()),
          strokes: s.strokes.length,
          note: firstFinisher === slot ? t.chunkClub.first : undefined,
        };
      }
      return { roundId: 'chunkClub', perSlot };
    },
  };
}
