// The game state machine. One object holds the whole game; the screen just draws it.
//
//   title → lobby → settings → [intro → countdown → live → result → leaderboard] x N → podium
//
// It is pure TypeScript: time comes in through tick(nowMs), strokes through stroke(e), and key
// presses through press(key). Sounds and voice calls go out as "effects" that the browser layer
// plays (drainEffects). This makes the whole game testable without a browser.
// (Warm-up calibration and Sleigh breaks are added in milestone 3.)

import { config } from '../config';
import type { ErgSample, Intent, Slot, StrokeEvent } from '../erg/types';
import { SLOTS } from '../erg/types';
import { t } from '../i18n';
import { createRound } from './rounds';
import { streakBonus } from './scoring';
import type { Baseline, Effect, RoundResult, RoundType } from './types';
import { assignTitles } from './podium';

export type Phase =
  | 'title' | 'lobby' | 'settings' | 'intro' | 'countdown' | 'live' | 'result' | 'leaderboard' | 'podium';

export type SlotMode = 'off' | 'bot' | 'manual' | 'pm5';
export type BotKind = 'beginner' | 'steady' | 'showoff';

export interface PlayerSlot {
  slot: Slot;
  mode: SlotMode;
  botKind: BotKind;
  names: string;         // "Kari" or "Kari & Ola" for a pair
  avatar: string;        // key from AVATARS
  joined: boolean;
  joinStrokes: number;
}

export interface Settings {
  length: 'quick' | 'session' | 'long';
  difficulty: 'easy' | 'normal' | 'hard';
  voiceOn: boolean;
  musicOn: boolean;
  voiceName: string;     // '' = automatic
  latencyMs: number;     // Bluetooth speaker delay; GO sound starts this much early
  layout: 'grid' | 'row';
  roundTypes: string[];
  pm5SampleRate: '500ms' | '250ms';  // how often a PM5 sends status packets
}

export const DEFAULT_SETTINGS: Settings = {
  length: 'session', difficulty: 'normal', voiceOn: true, musicOn: true,
  voiceName: '', latencyMs: 200, layout: 'grid', roundTypes: ['hitTheRate'], pm5SampleRate: '500ms',
};

export const AVATARS = ['reindeer', 'snowman', 'elf', 'gingerbread', 'penguin', 'santa', 'star', 'tree'];
const DEFAULT_BASELINE: Baseline = { splitS500: 130, powerW: 160 };

/** One finished round, kept for the leaderboard, podium titles and CSV export. */
export interface RoundRecord {
  index: number;
  roundId: string;
  roundName: string;
  result: RoundResult;
  streakBonus: Record<number, number>;
  totalsAfter: Record<number, number>;
  ranksBefore: Record<number, number>;
  ranksAfter: Record<number, number>;
}

export interface GameOptions {
  fast?: boolean;
  rng?: () => number;
  initialSlots?: Partial<PlayerSlot>[];
  settings?: Partial<Settings>;
}

export class GameMachine {
  phase: Phase = 'title';
  phaseStartMs = 0;
  now = 0;
  paused = false;
  private pausedAt = 0;

  slots: PlayerSlot[];
  settings: Settings;
  fast: boolean;
  rng: () => number;

  playlist: string[] = [];
  roundIndex = -1;            // index into playlist
  round: RoundType | null = null;
  roundDurationS = 0;
  totals: Record<number, number> = {};
  streaks: Record<number, number> = {};
  strokesTotal: Record<number, number> = {};
  history: RoundRecord[] = [];
  podiumStep = 0;             // 0 = nothing shown, 1 = 3rd, 2 = 2nd, 3 = 1st
  titles: Record<number, string> = {};
  gameDate = '';

  latest: Record<number, ErgSample | undefined> = {};
  /** false while a slot's erg connection is lost (its lane shows "lost"; its strokes simply stop). */
  online: Record<number, boolean> = { 1: true, 2: true, 3: true, 4: true };
  lastStroke: Record<number, StrokeEvent | undefined> = {};

  private effects: Effect[] = [];
  private beepsDone = 0;
  private goPlayed = false;

  constructor(opts: GameOptions = {}) {
    this.fast = !!opts.fast;
    this.rng = opts.rng ?? Math.random;
    this.settings = { ...DEFAULT_SETTINGS, ...opts.settings };
    this.slots = SLOTS.map((slot, i) => ({
      slot, mode: 'off', botKind: (['steady', 'beginner', 'showoff', 'steady'] as BotKind[])[i],
      names: `Player ${slot}`, avatar: AVATARS[i], joined: false, joinStrokes: 0,
      ...(opts.initialSlots?.[i] ?? {}),
    }));
  }

  // ---------- helpers ----------

  get activeSlots(): Slot[] {
    return this.slots.filter((s) => s.joined).map((s) => s.slot);
  }
  slotInfo(slot: Slot): PlayerSlot {
    return this.slots[slot - 1];
  }
  get tolerance(): number {
    return config.tolerance[this.settings.difficulty] ?? 1;
  }
  /** Seconds since the current screen started (frozen while paused). */
  get phaseElapsedS(): number {
    const now = this.paused ? this.pausedAt : this.now;
    return Math.max(0, (now - this.phaseStartMs) / 1000);
  }
  /** Total rounds in this game. */
  get roundCount(): number {
    return this.playlist.length;
  }

  private emit(e: Effect) {
    if (e.kind === 'voice' && !this.settings.voiceOn) return;
    this.effects.push(e);
  }
  drainEffects(): Effect[] {
    const out = this.effects;
    this.effects = [];
    return out;
  }

  private go(phase: Phase) {
    this.phase = phase;
    this.phaseStartMs = this.now;
    this.onEnter(phase);
  }

  /** Ranks (1 = best) from a totals table. Ties keep slot order. */
  ranks(totals: Record<number, number> = this.totals): Record<number, number> {
    const order = [...this.activeSlots].sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0) || a - b);
    const r: Record<number, number> = {};
    order.forEach((s, i) => (r[s] = i + 1));
    return r;
  }

  /** What bots should do right now. */
  intent(): Intent {
    if (this.phase === 'live' && this.round && !this.paused) return this.round.intent();
    return {};
  }

  // ---------- input ----------

  setSlot(slot: Slot, patch: Partial<PlayerSlot>) {
    const s = this.slotInfo(slot);
    Object.assign(s, patch);
    if (patch.mode !== undefined) {
      s.joined = false;
      s.joinStrokes = 0;
    }
  }

  setOnline(slot: Slot, on: boolean) {
    this.online[slot] = on;
  }

  updateSettings(patch: Partial<Settings>) {
    Object.assign(this.settings, patch);
  }

  sample(s: ErgSample) {
    this.latest[s.slot] = s;
  }

  stroke(e: StrokeEvent) {
    this.lastStroke[e.slot] = e;
    const info = this.slotInfo(e.slot);
    if (info.mode === 'off') return;

    if (this.phase === 'lobby' || this.phase === 'title' || this.phase === 'settings') {
      // Joining: row a few strokes and the tile pops.
      if (!info.joined) {
        info.joinStrokes++;
        if (info.joinStrokes >= config.joinStrokes) {
          info.joined = true;
          this.emit({ kind: 'sfx', name: 'pop' });
        }
      }
      return;
    }
    if (!info.joined) return;
    this.strokesTotal[e.slot] = (this.strokesTotal[e.slot] ?? 0) + 1;
    if (this.phase === 'live' && this.round && !this.paused) this.round.onStroke(e);
  }

  press(key: 'space' | 'pause' | 'skip' | 'escape') {
    if (key === 'pause') return this.togglePause();
    if (key === 'escape') {
      this.paused = false;
      this.round = null;
      this.emit({ kind: 'music', level: 'normal' });
      return this.go('lobby');
    }
    if (this.paused) return;
    if (key === 'skip') return this.advance(true);
    if (key === 'space') return this.advance(false);
  }

  private togglePause() {
    if (!['intro', 'countdown', 'live', 'result', 'leaderboard'].includes(this.phase)) return;
    if (!this.paused) {
      this.paused = true;
      this.pausedAt = this.now;
    } else {
      // Shift the screen's start time so the timer continues where it stopped.
      this.phaseStartMs += this.now - this.pausedAt;
      this.paused = false;
    }
  }

  /** SPACE (next) or S (skip). */
  private advance(skip: boolean) {
    switch (this.phase) {
      case 'title':
        return this.go('lobby');
      case 'lobby':
        if (this.activeSlots.length > 0) this.go('settings');
        return;
      case 'settings':
        return this.startGame();
      case 'intro':
        return this.go('countdown');
      case 'countdown':
        if (skip) this.go('live');
        return;
      case 'live':
        if (skip) this.endRound();
        return;
      case 'result':
        return this.go('leaderboard');
      case 'leaderboard':
        return this.nextRound();
      case 'podium':
        if (this.podiumStep < 3) {
          this.podiumStep = 3;
          this.emit({ kind: 'sfx', name: 'fanfare' });
          return;
        }
        return this.go('lobby');
    }
  }

  // ---------- flow ----------

  startGame() {
    const n = config.lengths[this.settings.length] ?? 6;
    const types = this.settings.roundTypes.length ? this.settings.roundTypes : ['hitTheRate'];
    this.playlist = Array.from({ length: n }, (_, i) => types[i % types.length]);
    this.roundIndex = -1;
    this.history = [];
    this.totals = {};
    this.streaks = {};
    this.strokesTotal = {};
    this.titles = {};
    this.gameDate = new Date().toISOString();
    for (const s of this.activeSlots) {
      this.totals[s] = 0;
      this.streaks[s] = 0;
      this.strokesTotal[s] = 0;
    }
    this.nextRound();
  }

  private nextRound() {
    this.roundIndex++;
    if (this.roundIndex >= this.playlist.length) return this.go('podium');
    this.round = createRound(this.playlist[this.roundIndex]);
    this.roundDurationS = this.round.durationS / (this.fast ? config.fastFactor : 1);
    this.go('intro');
  }

  private endRound() {
    if (!this.round) return;
    const result = this.round.result();
    const ranksBefore = this.ranks();
    const bonus: Record<number, number> = {};
    for (const s of this.activeSlots) {
      const r = result.perSlot[s];
      if (!r) continue;
      this.streaks[s] = r.hit ? (this.streaks[s] ?? 0) + 1 : 0;
      bonus[s] = r.hit ? streakBonus(this.streaks[s]) : 0;
      this.totals[s] = (this.totals[s] ?? 0) + r.points + bonus[s];
    }
    this.history.push({
      index: this.roundIndex, roundId: this.round.id, roundName: this.round.name, result,
      streakBonus: bonus, totalsAfter: { ...this.totals }, ranksBefore, ranksAfter: this.ranks(),
    });
    this.emit({ kind: 'voice', text: t.voice.timeUp, interrupt: true });
    this.emit({ kind: 'sfx', name: 'bells' });
    this.go('result');
  }

  private onEnter(phase: Phase) {
    switch (phase) {
      case 'lobby':
        this.emit({ kind: 'music', level: 'normal' });
        return;
      case 'intro':
        this.emit({ kind: 'sfx', name: 'whoosh' });
        this.emit({ kind: 'music', level: 'duck' });
        if (this.round) this.emit({ kind: 'voice', text: `${this.round.name}! ${this.round.rule}` });
        return;
      case 'countdown':
        this.beepsDone = 0;
        this.goPlayed = false;
        return;
      case 'live':
        if (!this.goPlayed) this.emit({ kind: 'sfx', name: 'go' });
        this.round!.start({
          slots: this.activeSlots,
          baselines: Object.fromEntries(this.activeSlots.map((s) => [s, DEFAULT_BASELINE])),
          tolerance: this.tolerance,
          closeBand: config.closeBandSpm,
          durationS: this.roundDurationS,
          startMs: this.now,
          rng: this.rng,
          emit: (e) => this.emit(e),
        });
        this.emit({ kind: 'music', level: 'normal' });
        return;
      case 'leaderboard':
        this.emit({ kind: 'sfx', name: 'whoosh' });
        return;
      case 'podium':
        this.round = null;
        this.podiumStep = 0;
        this.titles = assignTitles(this.activeSlots, this.history, this.strokesTotal);
        this.emit({ kind: 'music', level: 'loud' });
        this.emit({ kind: 'voice', text: t.voice.podium });
        this.emit({ kind: 'sfx', name: 'drumroll' });
        return;
    }
  }

  /** Called ~10 times a second with the current time. */
  tick(nowMs: number) {
    this.now = nowMs;
    if (this.paused) return;
    const el = this.phaseElapsedS;
    const tm = config.timing;

    switch (this.phase) {
      case 'intro':
        if (el >= tm.introS) this.go('countdown');
        break;
      case 'countdown': {
        // Beep at 3, 2, 1. The GO sound starts early by the speaker delay so it lands on time.
        const n = Math.floor(el);
        while (this.beepsDone <= n && this.beepsDone < tm.countdownS) {
          this.emit({ kind: 'sfx', name: 'beep' });
          this.beepsDone++;
        }
        if (!this.goPlayed && el * 1000 >= tm.countdownS * 1000 - this.settings.latencyMs) {
          this.emit({ kind: 'sfx', name: 'go' });
          this.goPlayed = true;
        }
        if (el >= tm.countdownS) this.go('live');
        break;
      }
      case 'live':
        this.round?.onTick(nowMs);
        if (el >= this.roundDurationS) this.endRound();
        break;
      case 'result':
        if (el >= tm.resultS) this.go('leaderboard');
        break;
      case 'leaderboard':
        if (el >= tm.leaderboardS) this.nextRound();
        break;
      case 'podium': {
        const step = Math.min(3, Math.floor(el / tm.podiumStepS));
        if (step > this.podiumStep) {
          this.podiumStep = step;
          if (step === 3) {
            this.emit({ kind: 'sfx', name: 'fanfare' });
            this.emit({ kind: 'sfx', name: 'cheer' });
            const winner = this.ranksEntries()[0];
            if (winner) this.emit({ kind: 'voice', text: t.voice.winner(this.slotInfo(winner).names) });
          } else {
            this.emit({ kind: 'sfx', name: 'pop' });
          }
        }
        break;
      }
    }
  }

  /** Active slots ordered best first. */
  ranksEntries(): Slot[] {
    const r = this.ranks();
    return [...this.activeSlots].sort((a, b) => r[a] - r[b]);
  }

  /** Seconds left in the live round (for the time bar). */
  get liveRemainingS(): number {
    return Math.max(0, this.roundDurationS - this.phaseElapsedS);
  }
}
