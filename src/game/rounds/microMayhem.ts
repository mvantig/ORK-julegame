// Micro Mayhem (solo, party): the cox shouts ONE word ("LONG!", "PUNCH!", "TWINS!") and everyone has a
// few strokes to do it. The word fills the screen with a burning fuse; lanes flash ✓ or ✗ with a quip.
// Each micro-game gets a little less time ("Speed up!"), and the Christmas Tree boss comes last.
// Every micro-game is judged against the rower's OWN warm-up numbers (see micro.ts), so anyone can pass.
//
// Points: 150 a pass, +50 to the first to pass (only while you still have snowflakes: each fail melts
// one), 300 for the boss, and +100 for everyone when a team micro-game (every 4th) all pass.
// The total is scaled so the best possible run is worth 1000.

import type { Intent, Slot, StrokeEvent } from '../../erg/types';
import { config } from '../../config';
import { t } from '../../i18n';
import { judgeMicro, MICRO_POOL, MICROS, rateOfE, TREE, type MicroId, type MicroJudgeInput, type Verdict } from '../micro';
import { tunerHint } from '../gauge';
import { withParticipation } from '../scoring';
import type { LaneView, RoundContext, RoundOptions, RoundResult, RoundType } from '../types';
import { isFresh, lengthS } from './common';

/** One micro-game as played: when it started, its time limit and each player's progress. */
interface Played {
  id: MicroId;
  n: number;                 // 1, 2, 3… (the boss has its own number too)
  startMs: number;
  windowMs: number;
  team: boolean;
  decidedAt?: number;        // when everyone had passed or failed (or the fuse burnt out)
  firstPasser?: Slot;
  lane: Record<number, { strokes: StrokeEvent[]; verdict: Verdict; rateAtCall: number }>;
}

/** The pick of micro-games: a shuffle of the pool, never the same one twice in a row. */
export function microOrder(count: number, rng: () => number): MicroId[] {
  const out: MicroId[] = [];
  let bag: MicroId[] = [];
  while (out.length < count) {
    if (!bag.length) bag = [...MICRO_POOL];
    const options = bag.filter((id) => id !== out[out.length - 1]);
    const pick = (options.length ? options : bag)[Math.floor(rng() * (options.length || bag.length))];
    bag.splice(bag.indexOf(pick), 1);
    out.push(pick);
  }
  return out;
}

export function createMicroMayhem(opts: Partial<RoundOptions> = {}): RoundType {
  const cfg = config.rounds.microMayhem;
  let ctx: RoundContext;
  let nowMs = 0;
  let order: MicroId[] = [];
  let hasBoss = true;
  const played: Played[] = [];
  const raw: Record<number, number> = {};
  const flakes: Record<number, number> = {};
  const last: Record<number, StrokeEvent | undefined> = {};

  const endMs = () => ctx.startMs + ctx.durationS * 1000;
  const cur = (): Played | undefined => played[played.length - 1];
  /** Still waiting for strokes (not yet decided)? */
  const live = (p: Played | undefined): boolean => !!p && p.decidedAt === undefined;
  const flashing = (p: Played | undefined) => !!p && p.decidedAt !== undefined && nowMs < p.decidedAt + cfg.flashS * 1000;
  const bossPlayed = () => played.some((p) => p.id === 'tree');
  /** The most points one player could have from the micro-games so far (for scaling to 1000). */
  const maxRaw = () => played.reduce((a, p) => a + (MICROS[p.id].boss ? cfg.bossPoints : cfg.passPoints) + cfg.firstBonus + (p.team ? cfg.teamBonus : 0), 0);
  const scaled = (slot: Slot) => {
    const m = maxRaw();
    return m ? Math.min(1000, Math.round((1000 * (raw[slot] ?? 0)) / m)) : 0;
  };
  const judgeInput = (p: Played, slot: Slot): MicroJudgeInput => ({
    strokes: p.lane[slot].strokes, base: ctx.baselines[slot], rateAtCall: p.lane[slot].rateAtCall, tolerance: ctx.tolerance,
  });
  const rateNow = (slot: Slot) => {
    const e = last[slot];
    return e && isFresh(e, nowMs) && isFinite(rateOfE(e)) && rateOfE(e) > 0 ? rateOfE(e) : ctx.baselines[slot].rate;
  };
  /** A fixed quip for this lane and micro-game (so it does not flicker). */
  const quip = (slot: Slot, p: Played, pass: boolean) => {
    const list = pass ? t.microMayhem.quipsPass : t.microMayhem.quipsFail;
    return list[(slot * 7 + p.n * 3) % list.length];
  };

  /** Start the next micro-game (or the boss when its time has come, or nothing when the round is nearly over). */
  function next(at: number) {
    const remaining = endMs() - at;
    const flashMs = cfg.flashS * 1000;
    const k = played.length;
    if (bossPlayed() || remaining < cfg.minWindowS * 1000 * 0.6) return false;
    let id: MicroId = order[k % order.length];
    // The fuse: a few seconds for each stroke, a little less each time ("Speed up!").
    const perStrokeS = Math.max(cfg.minStrokeS, cfg.strokeS * Math.pow(cfg.speedUp, k));
    const windowMs = (MICROS[id].strokes * perStrokeS + cfg.slackS) * 1000 + cfg.graceMs;
    let w = windowMs;
    if (hasBoss && remaining - (windowMs + flashMs) < cfg.bossS * 1000) {
      id = 'tree';
      w = remaining - flashMs;
    } else if (!hasBoss && remaining - (windowMs + flashMs) < (cfg.minWindowS + cfg.flashS) * 1000) {
      w = remaining - flashMs; // the last one gets all the time that is left
    }
    const team = !MICROS[id].boss && ctx.slots.length >= 2 && (k + 1) % cfg.teamEvery === 0;
    const p: Played = { id, n: k + 1, startMs: at, windowMs: w, team, lane: {} };
    // The rate at the call: the last stroke's. Straight after a pause or a slow slide that stroke was
    // deliberately slow, so keep the rate from before that one instead.
    const prev = played[k - 1];
    const carry = prev && (prev.id === 'pause' || prev.id === 'slide');
    for (const s of ctx.slots) p.lane[s] = { strokes: [], verdict: 'pending', rateAtCall: carry ? prev.lane[s].rateAtCall : rateNow(s) };
    played.push(p);
    // Shout the word. Every third one: "Speed up!" first.
    const word = t.microMayhem.voice[id];
    const speed = k > 0 && k % 3 === 0 && id !== 'tree' ? `${t.microMayhem.speedUp} ` : '';
    const teamCall = team ? `${t.microMayhem.teamVoice} ` : '';
    ctx.emit({ kind: 'sfx', name: id === 'tree' ? 'drumroll' : 'whoosh' });
    ctx.emit({ kind: 'voice', text: `${speed}${teamCall}${word}`, interrupt: true });
    return true;
  }

  /** Everyone has passed or failed (or time is up): give out the team bonus and start the flash. */
  function decide(p: Played, at: number) {
    if (p.decidedAt !== undefined) return;
    for (const s of ctx.slots) {
      if (p.lane[s].verdict === 'pending') settle(p, s as Slot, 'fail');
    }
    p.decidedAt = at;
    if (p.team && ctx.slots.every((s) => p.lane[s].verdict === 'pass')) {
      for (const s of ctx.slots) raw[s] = (raw[s] ?? 0) + cfg.teamBonus;
      ctx.emit({ kind: 'sfx', name: 'bells' });
      ctx.emit({ kind: 'voice', text: t.microMayhem.teamWin });
    }
  }

  function settle(p: Played, slot: Slot, v: Verdict) {
    p.lane[slot].verdict = v;
    if (v === 'pass') {
      raw[slot] = (raw[slot] ?? 0) + (MICROS[p.id].boss ? cfg.bossPoints : cfg.passPoints);
      if (p.firstPasser === undefined) {
        p.firstPasser = slot;
        if ((flakes[slot] ?? 0) > 0) raw[slot] += cfg.firstBonus;
      }
      ctx.emit({ kind: 'sfx', name: MICROS[p.id].boss ? 'fanfare' : 'pop' });
    } else if (v === 'fail') {
      flakes[slot] = Math.max(0, (flakes[slot] ?? 0) - 1);
    }
  }

  return {
    id: 'microMayhem',
    name: t.microMayhem.name,
    rule: t.microMayhem.rule,
    icon: '🎲',
    durationS: lengthS(cfg.durationS, opts.length ?? 'normal'),
    mode: 'solo',

    start(c) {
      ctx = c;
      nowMs = c.startMs;
      // The boss needs about 8 strokes: only when the round is long enough (not in a very short fast round).
      hasBoss = c.durationS >= cfg.bossS + 2 * cfg.minWindowS + cfg.firstS;
      order = microOrder(MICRO_POOL.length, c.rng);
      for (const s of c.slots) {
        raw[s] = 0;
        flakes[s] = cfg.snowflakes;
      }
      c.emit({ kind: 'voice', text: t.microMayhem.intro, interrupt: true });
    },

    onStroke(e) {
      if (!ctx.slots.includes(e.slot)) return;
      last[e.slot] = e;
      const p = cur();
      if (!p || !live(p) || e.t < p.startMs + cfg.graceMs) return;
      const lane = p.lane[e.slot];
      if (lane.verdict !== 'pending') return;
      lane.strokes.push(e);
      const v = judgeMicro(MICROS[p.id], judgeInput(p, e.slot));
      if (v !== 'pending') settle(p, e.slot, v);
      if (ctx.slots.every((s) => p.lane[s].verdict !== 'pending')) decide(p, e.t);
    },

    onTick(now) {
      nowMs = now;
      const p = cur();
      if (p && live(p) && now >= p.startMs + p.windowMs) decide(p, now);
      const q = cur();
      const free = !q ? now >= ctx.startMs + cfg.firstS * 1000 : q.decidedAt !== undefined && now >= q.decidedAt + cfg.flashS * 1000;
      if (free) next(now);
    },

    done() {
      // Over once the boss (or the last micro-game) has been decided and its flash has been seen.
      const p = cur();
      if (!p || live(p) || flashing(p)) return false;
      return bossPlayed() || endMs() - nowMs < cfg.minWindowS * 1000 * 0.6;
    },

    call() {
      const p = cur();
      if (!ctx || !p) return t.microMayhem.ready;
      if (live(p)) return t.microMayhem.words[p.id];
      // The flash: how it went.
      const passed = ctx.slots.filter((s) => p.lane[s].verdict === 'pass').length;
      if (ctx.slots.length === 1) return passed ? t.microMayhem.passedSolo : t.microMayhem.failedSolo;
      return t.microMayhem.passed(passed, ctx.slots.length);
    },

    intent(slot: Slot): Intent {
      const p = cur();
      if (!ctx || !p || !live(p)) return { targetRate: 22 };
      const lane = p.lane[slot];
      if (!lane || lane.verdict !== 'pending') return { targetRate: Math.round(lane?.rateAtCall ?? 22) };
      return MICROS[p.id].intent(Math.round(lane.rateAtCall), lane.strokes.length);
    },

    visual() {
      if (!ctx) return undefined;
      const p = cur();
      if (!p) return { kind: 'micro', word: '', hint: t.microMayhem.readyHint, fuse: 1, n: 0, boss: false, team: false };
      const fuse = live(p) ? Math.max(0, 1 - (nowMs - p.startMs) / p.windowMs) : 0;
      const lights = MICROS[p.id].boss ? ctx.slots.reduce((sum,slot) => {
        const x = judgeInput(p,slot);
        return sum + x.strokes.filter((e,i) => MICROS.tree.ok!(e,i,x)).length;
      },0) : 0;
      return { kind: 'micro', lights, word: t.microMayhem.words[p.id], hint: t.microMayhem.hints[p.id], fuse, n: p.n, boss: !!MICROS[p.id].boss, team: p.team };
    },

    liveView(slot: Slot): LaneView {
      const p = cur();
      const e = isFresh(last[slot], nowMs) ? last[slot] : undefined;
      const badge = (flakes[slot] ?? 0) > 0 ? '❄️'.repeat(flakes[slot]) : t.microMayhem.melted;
      // The meter fills through the round (like the other objectives) and ends on the final score.
      const progress = this.done!() ? 1 : Math.min(1, Math.max(0, (nowMs - ctx.startMs) / (ctx.durationS * 1000)));
      const points = Math.round(scaled(slot) * progress);
      if (!p) return { status: e ? 'close' : 'idle', badge, points };
      const lane = p.lane[slot];
      const def = MICROS[p.id];
      if (lane.verdict !== 'pending') {
        const pass = lane.verdict === 'pass';
        const first = pass && p.firstPasser === slot && ctx.slots.length > 1;
        return {
          status: pass ? 'on' : 'off',
          big: { kind: 'text', text: pass ? '✓' : '✗', sub: first ? t.microMayhem.first : quip(slot, p, pass) },
          badge, points,
        };
      }
      // Still going: one dot per counted stroke, and the micro-game's own tuner for the latest one.
      const latest = lane.strokes[lane.strokes.length - 1];
      const gauge = def.gauge?.(latest, judgeInput(p, slot));
      // The boss has 8 strokes: too many dots for a lane, so show the rate to row now instead.
      const dots = '●'.repeat(lane.strokes.length) + '○'.repeat(Math.max(0, def.strokes - lane.strokes.length));
      const big = def.boss
        ? { kind: 'text' as const, text: `${t.microMayhem.rate.toUpperCase()} ${TREE[Math.min(TREE.length - 1, lane.strokes.length)]}`, sub: t.microMayhem.strokeOf(lane.strokes.length + 1, def.strokes) }
        : { kind: 'text' as const, text: dots };
      return {
        status: !e ? 'idle' : gauge && latest ? tunerHint(gauge).cls : 'close',
        big,
        badge, points, gauge,
      };
    },

    result(): RoundResult {
      const perSlot: RoundResult['perSlot'] = {};
      for (const slot of ctx.slots) {
        const passes = played.filter((p) => p.lane[slot]?.verdict === 'pass').length;
        const strokes = played.reduce((a, p) => a + (p.lane[slot]?.strokes.length ?? 0), 0);
        const boss = played.some((p) => p.id === 'tree' && p.lane[slot]?.verdict === 'pass');
        perSlot[slot] = {
          points: withParticipation(scaled(slot), strokes),
          hit: played.length > 0 && passes >= played.length / 2,
          reactionS: null,
          hitShare: played.length ? passes / played.length : 0,
          strokes,
          note: t.microMayhem.note(passes, played.length, boss),
        };
      }
      return { roundId: 'microMayhem', perSlot };
    },
  };
}

