// Pause Drill (team): the pause drill crews do on the water. Rate 16 with a pause at hands away:
// the screen freezes ("PAUSE…") and a beep says ROW! every 3.75 s. Catch on the beep.
// Each catch within the window of a beep is "on the beat" (±0.5 s on Normal, ±0.75 Easy, ±0.375 Hard).
// The crew scores a "together" beat when everyone rowing caught on that beat.
// Points: up to 700 for your catches on the beat + up to 300 for the crew's together beats.

import type { Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { tunerHint } from '../gauge';
import { withParticipation } from '../scoring';
import type { Gauge, LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS } from './common';

/** Catch window in seconds either side of the beat, from the rate tolerance (Easy 2, Normal 1, Hard 0.5). */
export const beatWindowS = (tolerance: number) => 0.25 + 0.25 * tolerance;

/** The moment of a stroke's catch: the PM5's value when known, else the stroke's own time. */
const catchOf = (e: StrokeEvent) => e.catchT ?? e.t;

export function createPauseDrill(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.pauseDrill;
  let ctx: RoundContext;
  let nowMs = 0;
  let beats: number[] = [];
  let beeped = -1;
  let pauseTicked = -1;
  /** Per beat: each slot's catch offset in seconds (only the first catch near that beat counts). */
  const offsets: Record<number, number>[] = [];
  const last: Record<number, StrokeEvent | undefined> = {};
  const lastOffset: Record<number, number | undefined> = {};

  const windowS = () => beatWindowS(ctx.tolerance);
  /** Index of the beat nearest to a time. */
  const nearest = (tMs: number) => {
    let best = 0;
    beats.forEach((b, k) => { if (Math.abs(b - tMs) < Math.abs(beats[best] - tMs)) best = k; });
    return best;
  };
  /** Beats that are over (their window has passed) up to a time. */
  const doneBeats = (tMs: number) => beats.filter((b) => b + windowS() * 1000 < tMs).length;
  const onBeat = (k: number, slot: Slot) => offsets[k]?.[slot] !== undefined && Math.abs(offsets[k][slot]) <= windowS();
  /** A beat where everyone who caught near it was on time (and at least two did). */
  const together = (k: number) => {
    const who = Object.keys(offsets[k] ?? {});
    return who.length >= Math.min(2, ctx.slots.length) && who.length === ctx.slots.length && who.every((s) => onBeat(k, Number(s) as Slot));
  };
  const scoreUpTo = (slot: Slot, n: number) => {
    if (n <= 0) return { points: 0, on: 0, crew: 0 };
    let on = 0;
    let crew = 0;
    for (let k = 0; k < n; k++) {
      if (onBeat(k, slot)) on++;
      if (together(k)) crew++;
    }
    return { points: Math.round((700 * on) / n + (300 * crew) / n), on, crew };
  };
  const pausedNow = () => beats.some((b) => nowMs >= b - cfg.pauseS * 1000 && nowMs < b);

  return {
    id: 'pauseDrill',
    name: t.pauseDrill.name,
    rule: t.pauseDrill.rule,
    icon: '⏸️',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'team',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      // The beat keeps its real speed even in fast mode: it is a stroke rhythm, not a timetable.
      const end = c.startMs + c.durationS * 1000;
      beats = [];
      for (let b = c.startMs + Math.min(cfg.firstBeatS * 1000, c.durationS * 400); b <= end - 1000; b += cfg.beatS * 1000) beats.push(b);
      beats.forEach(() => offsets.push({}));
      c.emit({ kind: 'voice', text: t.voice.pauseDrill, interrupt: true });
    },

    onStroke(e) {
      if (!ctx.slots.includes(e.slot)) return;
      last[e.slot] = e;
      const at = catchOf(e);
      if (at < ctx.startMs || !beats.length) return;
      const k = nearest(at);
      const off = (at - beats[k]) / 1000;
      if (Math.abs(off) > cfg.beatS / 2) return;
      lastOffset[e.slot] = off;
      if (offsets[k][e.slot] === undefined) offsets[k][e.slot] = off;
      if (together(k) && Object.keys(offsets[k]).length === ctx.slots.length && ctx.slots.length > 1) ctx.emit({ kind: 'sfx', name: 'chime' });
    },

    onTick(now) {
      nowMs = now;
      beats.forEach((b, k) => {
        if (k > pauseTicked && now >= b - cfg.pauseS * 1000) {
          pauseTicked = k;
          ctx.emit({ kind: 'sfx', name: 'tick' });
        }
        if (k > beeped && now >= b) {
          beeped = k;
          ctx.emit({ kind: 'sfx', name: 'beep' });
        }
      });
    },

    call() {
      return ctx && pausedNow() ? t.pauseDrill.pause : t.pauseDrill.row;
    },

    intent() {
      return ctx && beats.length ? { targetRate: 16, beat: { firstMs: beats[0], periodMs: cfg.beatS * 1000 } } : { targetRate: 16 };
    },

    visual() {
      return ctx ? { kind: 'freeze', frozen: pausedNow() } : undefined;
    },

    liveView(slot: Slot): LaneView {
      const fresh = isFresh(last[slot], nowMs);
      const off = fresh ? lastOffset[slot] : undefined;
      const gauge: Gauge = { kind: 'timing', value: off, target: 0, tolerance: windowS(), closeBand: 0.3, span: 1.5, label: '♪' };
      const word = off === undefined ? '–' : Math.abs(off) <= windowS() ? t.pauseDrill.onBeat : off < 0 ? t.pauseDrill.early : t.pauseDrill.late;
      const n = doneBeats(nowMs);
      const s = scoreUpTo(slot, n);
      return {
        status: off === undefined ? 'idle' : tunerHint(gauge).cls,
        big: { kind: 'text', text: word, sub: off !== undefined ? `${off > 0 ? '+' : ''}${off.toFixed(1)} s` : undefined },
        badge: s.crew ? t.pauseDrill.crew(s.crew) : undefined,
        points: Math.round(s.points * (n / Math.max(1, beats.length))),
        gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      const n = beats.length;
      for (const slot of ctx.slots) {
        const s = scoreUpTo(slot, n);
        const strokes = offsets.filter((o) => o[slot] !== undefined).length;
        perSlot[slot] = {
          points: withParticipation(s.points, strokes),
          hit: n > 0 && s.on >= n / 2,
          reactionS: null,
          hitShare: n ? s.on / n : 0,
          strokes,
          note: t.pauseDrill.note(s.on, n),
        };
      }
      return { roundId: 'pauseDrill', perSlot };
    },
  };
}
