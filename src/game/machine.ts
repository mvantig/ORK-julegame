// The game state machine. One object holds the whole game; the screen just draws it.
//
//   title → lobby → settings → warmup → [intro → countdown → live → result → (leaderboard)
//                                         | sleigh break] x N → podium
//
// It is pure TypeScript: time comes in through tick(nowMs), strokes through stroke(e), and key
// presses through press(key). Sounds and voice calls go out as "effects" that the browser layer
// plays (drainEffects). This makes the whole game testable without a browser.

import { StrokeSync } from './strokeSync';
import { config } from '../config';
import type { ErgSample, Intent, Slot, StrokeEvent } from '../erg/types';
import { MAX_ERGS, SLOTS } from '../erg/types';
import { checkBest, gameBestId, nightBestKey, objectiveBestKey, type BestCheck, type Bests } from './bests';
import { t } from '../i18n';
import { createRound } from './rounds';
import { setRateSource, type RateSource } from './rounds/common';
import { activeFactor, groupScores, sharedPlaces, streakBonus } from './scoring';
import { roundAwards, type Award } from './awards';
import type { Baseline, Effect, ObjectiveLength, RoundResult, RoundType, ScoreMode, SfxName } from './types';
import { assignTitles } from './podium';
import { baselineName, computeBaseline, DEFAULT_BASELINE, personKey, personNames } from './baseline';
import { hypeFor, transitionFor, type Hype, type TransitionKind } from './hype';
import { hasEvent, leaderboardS, planFixed, planRandom, planSeconds, READY_SESSIONS, warmupS, type PlanItem } from './session';
import { OBJECTIVES } from './rounds';


/** The sound that goes with each transition: always the same one, timed to its animation. */
const TRANSITION_SFX: Record<TransitionKind, SfxName> = { sleigh: 'trSleigh', snow: 'trSnow', gift: 'trGift', stripes: 'trStripes', final: 'trFinal' };

export type Phase =
  | 'title' | 'lobby' | 'settings' | 'warmup' | 'intro' | 'countdown' | 'live' | 'result' | 'leaderboard'
  | 'sleigh' | 'podium';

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
  /** For a pair sharing an erg: which of the two is rowing now (0 or 1). Changes at each SWAP. */
  rower: number;
}

/** A saved "My session": a named list of event ids (optionally "id:short|normal|long") and 'sleigh'. */
export interface SavedSession {
  name: string;
  items: string[];
}

export interface Settings {
  /** Game length in minutes (5-30). The game fills it with objectives and ends with the podium on time. */
  gameMinutes: number;
  objectiveLength: ObjectiveLength;
  /** 'random', 'mine' (My session), or a ready-made session id (see READY_SESSIONS). */
  order: string;
  /** Random sessions: a Sleigh break after this many objectives (0 = off). */
  sleighEvery: number;
  /** Objectives allowed in random sessions. */
  pool: string[];
  /** The list being built in "My session". */
  myItems: string[];
  mySessions: SavedSession[];
  /** The saved session that myItems came from ('' = a new one not saved yet). */
  myName: string;
  /** Warm-up at the start (measures everyone's normal stroke). */
  warmup: boolean;
  /** Team cup: one shared cup on screen that fills while rowers are on target. */
  teamCup: boolean;
  /** The last objective is a bonus round: its points count double. */
  training?: boolean;
  finalDouble: boolean;
  difficulty: 'easy' | 'normal' | 'hard';
  voiceOn: boolean;
  musicOn: boolean;
  /** Sound effects (beeps, GO, chimes, cheers, transitions) on or off. */
  sfxOn: boolean;
  /** Volume sliders, 0 to 100. */
  musicVolume: number;
  sfxVolume: number;
  /** Christmas music (Jingle Bells, Deck the Halls) or the normal, non-seasonal music. */
  musicStyle: 'christmas' | 'normal';
  /** How the sound is mixed: 'home' = gentle, 'boathouse' = loud and punchy for a big, noisy room. */
  room: 'home' | 'boathouse';
  /** Who calls the game: recorded Santa, a recorded all-year announcer, or the computer's own voice. */
  voicePack: VoicePack;
  voiceName: string;     // computer voice ('' = automatic): for 'computer', and for players' names
  latencyMs: number;     // Bluetooth speaker delay; GO sound starts this much early
  /** With 3 or 4 ergs: a 2 x 2 grid or all in a row. Other numbers have one fixed layout. */
  layout: 'grid' | 'row';
  /** How many ergs (lobby tiles) to show: 1 to MAX_ERGS. "+ Add erg" and "Remove" change it. */
  ergCount: number;
  pm5SampleRate: '500ms' | '250ms';  // how often a PM5 sends status packets
  /** Stroke rate shown and scored: 'pm5' = exactly what the PM5 shows (default), 'instant' = per stroke, reacts at once. */
  rateSource: RateSource;
}

export type VoicePack = 'santa' | 'announcer' | 'computer';

export const DEFAULT_SETTINGS: Settings = {
  gameMinutes: config.gameMinutes.default, objectiveLength: 'normal', order: 'random', sleighEvery: config.sleighEvery,
  pool: OBJECTIVES.map((o) => o.id), myItems: [], mySessions: [], myName: '', warmup: true, teamCup: true, finalDouble: true,
  difficulty: 'normal', voiceOn: true, musicOn: true, sfxOn: true, musicVolume: 80, sfxVolume: 80, musicStyle: 'christmas', room: 'boathouse',
  voicePack: 'santa', voiceName: '', latencyMs: 200, layout: 'grid', ergCount: 1, pm5SampleRate: '500ms', rateSource: 'pm5',
};

export const AVATARS = ['reindeer', 'snowman', 'elf', 'gingerbread', 'penguin', 'santa', 'star', 'tree'];

/** One finished round, kept for the leaderboard, podium titles and CSV export. */
export interface RoundRecord {
  index: number;
  roundId: string;
  roundName: string;
  mode: ScoreMode;
  result: RoundResult;
  /** Who was rowing on each slot (for pairs sharing an erg). */
  rowers: Record<number, string>;
  streakBonus: Record<number, number>;
  /** Each player's score against their personal best on this objective. */
  bests?: Record<number, BestCheck>;
  totalsAfter: Record<number, number>;
  ranksBefore: Record<number, number>;
  ranksAfter: Record<number, number>;
  /** Fun awards for the result screen (up to 2, group games only). */
  awards?: Award[];
  /** The bonus round: points counted double. */
  double?: boolean;
  /** The length this event was played at. */
  length?: ObjectiveLength;
  /** The coach ended it early with S: its scores don't count as personal records. */
  skipped?: boolean;
  voided?: boolean;
  /** Ergs that lost their connection during this event (their scores don't count as personal records). */
  dropped?: Slot[];
}

export interface GameOptions {
  fast?: boolean;
  rng?: () => number;
  initialSlots?: Partial<PlayerSlot>[];
  settings?: Partial<Settings>;
}

/** Events where stopping is part of the game: no "keep rowing" factor. */
const PAUSE_EVENTS = new Set(['freeze', 'microMayhem']);

export class GameMachine {
  phase: Phase = 'title';
  phaseStartMs = 0;
  now = 0;
  paused = false;
  private pausedAt = 0;
  /**
   * Time spent paused during the current live objective. Rounds see a clock without the pauses
   * (stroke times and "now" are shifted back by this), so their inner timetables never skip ahead.
   */
  private livePausedMs = 0;
  /** Slots that have locked onto the current call (for the "locked on" chime), and the call it was for. */
  private locked = new Set<number>();
  private lockedCall = '';
  private lastTickSecond = 0;
  /** Everyone on target at once (2 or more players): the screen celebrates. */
  inSync = false;
  /** Everyone catching together, stroke after stroke (the rainbow background). */
  strokeSync = new StrokeSync();
  get rowingInSync(): boolean {
    return this.phase === 'live' && !this.paused && this.strokeSync.active(this.now);
  }
  private lastSyncSound = -Infinity;
  /** Team cup: how full it is now (0 to 1), how many times it filled this game, and the "full!" moment. */
  cup = 0;
  cupsFilled = 0;
  cupFullUntil = 0;
  private lastCupMs = 0;
  /** After one ESC during a game: until this time, a second ESC ends the game. */
  escArmedUntil = 0;
  /** Is a game running (warm-up to the last leaderboard)? */
  get inGame(): boolean {
    return ['warmup', 'intro', 'countdown', 'live', 'result', 'leaderboard', 'sleigh'].includes(this.phase);
  }
  /** Show "Press ESC again to end the game"? */
  get escArmed(): boolean {
    return this.escArmedUntil > this.now;
  }

  slots: PlayerSlot[];
  settings: Settings;
  fast: boolean;
  rng: () => number;

  playlist: PlanItem[] = [];
  roundIndex = -1;            // index into playlist (objectives and Sleigh breaks)
  round: RoundType | null = null;
  /** Length of the event being played (a built session can give each event its own). */
  roundLength: ObjectiveLength = 'normal';
  roundDurationS = 0;
  totals: Record<number, number> = {};
  streaks: Record<number, number> = {};
  strokesTotal: Record<number, number> = {};
  history: RoundRecord[] = [];
  podiumStep = 0;             // 0 = nothing shown, 1 = 3rd, 2 = 2nd, 3 = 1st
  titles: Record<number, string> = {};
  gameDate = '';
  /** Everyone's warm-up numbers, per person (key "slot:person", see personKey). */
  baselines: Record<string, Baseline> = {};
  private warmStrokes: Record<string, StrokeEvent[]> = {};
  private warmSwapped = false;

  /** Personal bests, loaded from and saved to the browser by the app (see ui/storage.ts). */
  bests: Bests = {};
  /**
   * Each person's last measured warm-up, by name, loaded from and saved to the browser by the app.
   * When the warm-up is switched off, scoring uses these (or a standard rower for someone new).
   */
  knownBaselines: Record<string, Baseline> = {};
  /** At the podium: each slot's game total against their best game so far. */
  nightBests: Record<number, BestCheck> = {};

  latest: Record<number, ErgSample | undefined> = {};
  /** false while a slot's erg connection is lost (its lane shows "lost"; its strokes simply stop). */
  online: Record<number, boolean> = Object.fromEntries(SLOTS.map((s) => [s, true]));
  lastStroke: Record<number, StrokeEvent | undefined> = {};

  private effects: Effect[] = [];
  private beepsDone = 0;
  private introVoiceDone = false;
  private goPlayed = false;

  constructor(opts: GameOptions = {}) {
    this.fast = !!opts.fast;
    this.rng = opts.rng ?? Math.random;
    this.settings = { ...DEFAULT_SETTINGS, ...opts.settings };
    setRateSource(this.settings.rateSource);
    this.slots = SLOTS.map((slot, i) => ({
      slot, mode: 'off', botKind: (['steady', 'beginner', 'showoff', 'steady'] as BotKind[])[i % 4],
      names: `Player ${slot}`, avatar: AVATARS[i % AVATARS.length], joined: false, joinStrokes: 0, rower: 0,
      ...(opts.initialSlots?.[i] ?? {}),
    }));
  }

  // ---------- helpers ----------

  /**
   * The players in the game. Before the game: everyone who has joined. From Start to the podium: the
   * list fixed at Start (see startGame), so a lane that drops out or a tile changed in the lobby can't
   * add or remove a player halfway through.
   */
  get activeSlots(): Slot[] {
    if (this.roster && this.phase !== 'title' && this.phase !== 'lobby' && this.phase !== 'settings') return this.roster;
    return this.slots.filter((s) => s.joined).map((s) => s.slot);
  }
  /** The players fixed at Start (null before the first game). */
  private roster: Slot[] | null = null;
  /** Joined and connected now: the players a game started now would have. */
  get readySlots(): Slot[] {
    return this.slots.filter((s) => s.joined && this.online[s.slot]).map((s) => s.slot);
  }
  /** Joined, but their erg has lost its connection: a game started now would leave them out. */
  get leftOut(): Slot[] {
    return this.slots.filter((s) => s.joined && !this.online[s.slot]).map((s) => s.slot);
  }
  /**
   * Test rowers (bots and the keyboard rower) don't set personal records, so a test run never becomes
   * the bar for a real rower with the same name. The simulator turns this on for its own tests.
   */
  recordTestRowers = false;
  private countsForRecords(slot: Slot): boolean {
    const mode = this.slotInfo(slot).mode;
    return this.recordTestRowers || (mode !== 'bot' && mode !== 'manual');
  }
  /** Ergs that were offline at some moment of the current event. */
  private droppedNow = new Set<Slot>();
  /** Stroke times (on the round's clock) of each rower during the live event: to see who kept rowing. */
  private liveStrokes: Record<number, number[]> = {};
  private liveStartMs = 0;
  /** Set by the screen: is the voice still talking? The intro card waits for it. */
  voiceBusy: () => boolean = () => false;
  slotInfo(slot: Slot): PlayerSlot {
    return this.slots[slot - 1];
  }
  /**
   * Ergs shown in the lobby: the chosen number, but never fewer than the highest erg in use
   * (a bot added with a number key, or a saved setup), and always 1 to MAX_ERGS.
   */
  get ergCount(): number {
    const used = Math.max(0, ...this.slots.filter((s) => s.mode !== 'off').map((s) => s.slot));
    return Math.max(1, Math.min(MAX_ERGS, Math.max(this.settings.ergCount || 1, used)));
  }
  /** The lobby slots on screen, 1 up to ergCount. */
  get lobbySlots(): Slot[] {
    return SLOTS.slice(0, this.ergCount);
  }
  /** "+ Add erg" in the lobby (only before the game starts). */
  addErg() {
    if (this.phase !== 'lobby' || this.ergCount >= MAX_ERGS) return;
    this.updateSettings({ ergCount: this.ergCount + 1 });
  }
  /** "Remove erg" in the lobby: takes away the last one (its erg or bot is switched off). */
  removeErg() {
    if (this.phase !== 'lobby' || this.ergCount <= 1) return;
    const last = this.ergCount as Slot;
    this.setSlot(last, { mode: 'off' });
    this.updateSettings({ ergCount: last - 1 });
  }
  get tolerance(): number {
    return config.tolerance[this.settings.difficulty] ?? 1;
  }
  /** Seconds since the current screen started (frozen while paused). */
  get phaseElapsedS(): number {
    const now = this.paused ? this.pausedAt : this.now;
    return Math.max(0, (now - this.phaseStartMs) / 1000);
  }
  /** Number of objectives in this game (Sleigh breaks not counted). */
  get roundCount(): number {
    return this.playlist.filter((i) => i.kind === 'objective').length;
  }
  /** 1-based number of the current objective. */
  get objectiveNumber(): number {
    return this.playlist.slice(0, this.roundIndex + 1).filter((i) => i.kind === 'objective').length;
  }
  get currentItem(): PlanItem | undefined {
    return this.playlist[this.roundIndex];
  }
  /** Is this the last objective of the game? */
  /** The animated transition shown as the next objective's card comes in. */
  get transition(): TransitionKind {
    return transitionFor(this.objectiveNumber, this.isLastObjective);
  }

  /** One motivating line for the next-objective card, from the standings so far. */
  get hype(): Hype {
    const solo = this.activeSlots.length === 1 ? this.activeSlots[0] : undefined;
    return hypeFor({
      objectiveNumber: this.objectiveNumber,
      isLast: this.isLastObjective,
      soloBest: solo !== undefined ? this.bestNow(solo) : undefined,
      players: this.activeSlots.map((s) => ({ name: this.rowerName(s), total: this.totals[s] ?? 0, streak: this.streaks[s] ?? 0 })),
    });
  }

  /** The personal best of whoever rows on this slot, for the current objective (undefined = none yet). */
  bestNow(slot: Slot): number | undefined {
    if (!this.round) return undefined;
    return this.bests[objectiveBestKey(this.rowerName(slot), this.round.id, this.roundLength, this.settings.difficulty)];
  }

  get isLastObjective(): boolean {
    return !this.playlist.slice(this.roundIndex + 1).some((i) => i.kind === 'objective');
  }
  /** Which rate the PM5s should wait for right now. Micro Mayhem judges only the instant rate within a
   *  few strokes, so its strokes must not wait for the next status packet (that could miss a fuse). */
  get ergRateSource(): RateSource {
    return this.round?.id === 'microMayhem' ? 'instant' : this.settings.rateSource;
  }

  /** The bonus round: the last objective of a game with more than one, when double points are on. */
  get isBonusRound(): boolean {
    return this.settings.finalDouble && this.roundCount > 1 && this.isLastObjective;
  }
  /** Points multiplier for the current objective (2 in the bonus round). */
  get pointsFactor(): number {
    return this.isBonusRound ? 2 : 1;
  }

  /** The people on a slot: one name, or two for a pair sharing an erg. */
  persons(slot: Slot): string[] {
    return personNames(this.slotInfo(slot).names);
  }
  /** Name of whoever is rowing on this slot right now. */
  rowerName(slot: Slot): string {
    const p = this.persons(slot);
    return p[this.slotInfo(slot).rower % p.length];
  }
  isPair(slot: Slot): boolean {
    return this.persons(slot).length > 1;
  }
  /** The warm-up numbers of whoever is rowing on this slot now. */
  baselineFor(slot: Slot): Baseline {
    const info = this.slotInfo(slot);
    return this.baselines[personKey(slot, info.rower % this.persons(slot).length)] ?? DEFAULT_BASELINE;
  }
  /** Seconds the warm-up lasts in this game. */
  get warmupDurationS(): number {
    return warmupS(this.gameMinutes) / (this.fast ? config.fastFactor : 1);
  }
  get sleighDurationS(): number {
    return config.timing.sleighS / (this.fast ? config.fastFactor : 1);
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
    if (phase === 'live' || this.phase === 'live') this.strokeSync.reset();
    this.phase = phase;
    this.phaseStartMs = this.now;
    this.onEnter(phase);
  }

  /** Ranks (1 = best) from a totals table. Equal scores share a place. */
  ranks(totals: Record<number, number> = this.totals): Record<number, number> {
    const order = [...this.activeSlots].sort((a, b) => (totals[b] ?? 0) - (totals[a] ?? 0) || a - b);
    const r: Record<number, number> = {};
    order.forEach((s, i) => { r[s] = i && totals[s] === totals[order[i - 1]] ? r[order[i - 1]] : i + 1; });
    return r;
  }

  /** What bots on this slot should do right now. */
  intent(slot: Slot = 1): Intent {
    if (this.paused) return {};
    if (this.phase === 'live' && this.round) {
      const it = this.round.intent(slot);
      // Rounds keep time without the pauses; bots row on the real clock, so move a beat by the paused time.
      return it.beat ? { ...it, beat: { ...it.beat, firstMs: it.beat.firstMs + this.livePausedMs } } : it;
    }
    if (this.phase === 'warmup') return { targetRate: 20 };
    if (this.phase === 'sleigh') return { targetRate: 18, pressure: 0.5 };
    return {};
  }

  // ---------- input ----------

  setSlot(slot: Slot, patch: Partial<PlayerSlot>) {
    const s = this.slotInfo(slot);
    Object.assign(s, patch);
    this.preparedPlan = null; // names or players changed: plan again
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
    setRateSource(this.settings.rateSource);
    this.preparedPlan = null; // the settings screen draws a new plan
  }

  /** The plan shown on the settings screen; the game then plays exactly this one. */
  preparedPlan: PlanItem[] | null = null;
  preparePlan(): PlanItem[] {
    return (this.preparedPlan ??= this.plan());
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
          this.preparedPlan = null; // the roster changed: plan again
          this.emit({ kind: 'sfx', name: 'pop' });
        }
      }
      return;
    }
    if (!info.joined || this.paused || !['warmup','sleigh','live'].includes(this.phase) || !this.activeSlots.includes(e.slot)) return;
    this.strokesTotal[e.slot] = (this.strokesTotal[e.slot] ?? 0) + 1;
    if (this.phase === 'warmup' && !this.paused) this.warmupStroke(e);
    if (this.phase === 'live' && this.round && !this.paused) {
      const shift = this.livePausedMs;
      this.round.onStroke(shift ? { ...e, t: e.t - shift, catchT: e.catchT !== undefined ? e.catchT - shift : undefined } : e);
      // Only continuous targets have a meaningful consecutive-hit counter.
      if (['hitTheRate','rateLadder','pairRate','pairLadder','splitSniper','ghostRhythm','ghostCrew'].includes(this.round.id)) {
        const on = this.round.liveView(e.slot).status === 'on';
        const n = this.runs[e.slot] = on ? (this.runs[e.slot] ?? 0) + 1 : 0;
        if ((n === 3 || n === 5 || n === 10) && this.now - this.lastRunSound >= 800) {
          this.emit({kind:'sfx', name:n === 3 ? 'run3' : n === 5 ? 'run5' : 'run10'});
          this.lastRunSound = this.now;
        }
      }
      (this.liveStrokes[e.slot] ??= []).push(e.t - shift);
      this.strokeSync.stroke(e, this.activeSlots.filter((s) => this.online[s]));
    }
  }

  private cupBefore = { cup: 0, cupsFilled: 0 };
  bestSync = 0;
  runs: Record<number, number> = {};
  private lastRunSound = -Infinity;
  private syncBefore = 0;

  /** Coach decisions are available only from a paused live round. */
  decide(action: 'replay' | 'bank' | 'void') {
    if (!this.paused || this.phase !== 'live') return;
    this.togglePause();
    if (action === 'replay') {
      Object.assign(this, this.cupBefore);
      this.bestSync = this.syncBefore;
      this.cupFullUntil = 0;
      this.inSync = false;
      this.roundIndex--;
      this.nextRound();
    } else this.endRound(true, action === 'void');
  }

  press(key: 'space' | 'pause' | 'skip' | 'escape') {
    if (key === 'pause') return this.togglePause();
    if (key === 'escape') {
      // During a game, ESC must be pressed twice within 2 s, so one stray key press can't end it.
      if (this.inGame && !(this.escArmedUntil > this.now)) {
        this.escArmedUntil = this.now + 2000;
        return;
      }
      this.escArmedUntil = 0;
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
    if (!['warmup', 'intro', 'countdown', 'live', 'result', 'leaderboard', 'sleigh'].includes(this.phase)) return;
    if (!this.paused) {
      this.paused = true;
      this.pausedAt = this.now;
    } else {
      // Shift the screen's start time so the timer continues where it stopped.
      this.phaseStartMs += this.now - this.pausedAt;
      if (this.phase === 'live') this.livePausedMs += this.now - this.pausedAt;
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
        if (this.readySlots.length === 0) return; // nobody connected: nothing to start
        return this.startGame();
      case 'warmup':
        // SPACE or S ends the warm-up early; whoever has too few strokes gets default numbers.
        return this.endWarmup();
      case 'sleigh':
        return this.nextRound();
      case 'intro':
        return this.go('countdown');
      case 'countdown':
        if (skip) this.go('live');
        return;
      case 'live':
        if (skip) this.endRound(true, true);
        return;
      case 'result':
        return this.afterResult();
      case 'leaderboard':
        return this.nextRound();
      case 'podium':
        if (this.podiumStep < 3) {
          this.podiumStep = 3;
          this.emit({ kind: 'sfx', name: 'fanfare' });
          this.emit({ kind: 'sfx', name: 'cheerBig' });
          return;
        }
        return this.go('lobby');
    }
  }

  // ---------- flow ----------

  /** The playlist the settings would give right now (also used by the settings screen for its time). */
  plan(): PlanItem[] {
    const s = this.settings;
    const players = this.planPlayers;
    const minutes = this.gameMinutes;
    // A built list with no event (empty, or only Sleigh breaks) plays a surprise mix, like an empty one.
    if (s.order === 'mine' && hasEvent(s.myItems)) return planFixed(s.myItems, { players, minutes, rng: this.rng });
    if (READY_SESSIONS[s.order]) return planFixed(READY_SESSIONS[s.order], { players, minutes, rng: this.rng });
    return planRandom({
      minutes, length: s.objectiveLength, pool: s.pool, players, sleighEvery: s.sleighEvery, rng: this.rng,
    });
  }

  /**
   * The game length that sets the warm-up and leaderboard rules. Random: the slider.
   * Ready-made sessions are 10-minute games. My session: worked out from the list itself.
   */
  get gameMinutes(): number {
    const s = this.settings;
    if (READY_SESSIONS[s.order]) return 10;
    if (s.order === 'mine' && hasEvent(s.myItems)) return this.listMinutes(s.myItems);
    return s.gameMinutes;
  }

  /** Who the plan is made for: the players who have joined (one rower if nobody has yet). */
  get planPlayers(): Slot[] {
    return this.activeSlots.length ? this.activeSlots : ([1] as Slot[]);
  }

  /** A built list counts as a 10- or 20-minute game (warm-up and leaderboard rules), from its own length. */
  private listMinutes(items: string[]): number {
    const full = planSeconds(planFixed(items, { players: this.planPlayers, minutes: 30, rng: () => 0 }), this.settings.objectiveLength, 30);
    return full / 60 <= 11 ? 10 : 20;
  }

  /**
   * Seconds a plan takes, from the warm-up (if on) to the end of the podium. Pass a built list (a saved
   * session card) to time it the same way the game would play it with the players here now.
   */
  planDurationS(plan: PlanItem[] | string[] = this.preparePlan()): number {
    let minutes = this.gameMinutes;
    let items = plan as PlanItem[];
    if (plan.length && typeof plan[0] === 'string') {
      const list = plan as string[];
      if (!hasEvent(list)) return 0;
      minutes = this.listMinutes(list);
      items = planFixed(list, { players: this.planPlayers, minutes, rng: () => 0 });
    }
    let s = planSeconds(items, this.settings.objectiveLength, minutes) - (this.settings.warmup ? 0 : warmupS(minutes));
    const last = items.map(i => i.kind).lastIndexOf("objective");
    if (this.settings.training) for (const [index,item] of items.entries()) {
      if (item.kind === 'objective') s -= config.timing.introS + config.timing.resultS - 6 + (item.leaderboard && index !== last ? leaderboardS(minutes) - 3 : 0);
    }
    return s / (this.fast ? config.fastFactor : 1);
  }

  get introSeconds() { return this.settings.training ? 3 : config.timing.introS; }
  get resultSeconds() { return this.settings.training ? 3 : config.timing.resultS; }
  get boardSeconds() { return this.settings.training ? 3 : leaderboardS(this.gameMinutes); }

  // Save at a completed event boundary. No timers, devices or in-flight events.
  checkpoint() {
    return {
      gameDate: this.gameDate, settings: this.settings, playlist: this.playlist, roundIndex: this.roundIndex,
      history: this.history, totals: this.totals, streaks: this.streaks, strokesTotal: this.strokesTotal,
      baselines: this.baselines, bestSync: this.bestSync, cup: this.cup, cupsFilled: this.cupsFilled,
      players: this.activeSlots.map(slot => ({...this.slotInfo(slot)})),
    };
  }

  canResume(c: ReturnType<GameMachine['checkpoint']>) {
    return this.phase === 'lobby' && c.players.length === this.activeSlots.length &&
      c.players.every(p => this.readySlots.includes(p.slot) && this.slotInfo(p.slot).names === p.names &&
        this.slotInfo(p.slot).mode === p.mode);
  }

  resume(c: ReturnType<GameMachine['checkpoint']>) {
    if (!this.canResume(c)) return;
    this.updateSettings(c.settings);
    this.roster = c.players.map(p => p.slot);
    for (const p of c.players) this.slotInfo(p.slot).rower = p.rower;
    this.playlist = c.playlist;
    this.history = c.history;
    this.roundIndex = c.roundIndex;
    this.totals = c.totals;
    this.streaks = c.streaks;
    this.strokesTotal = c.strokesTotal;
    this.baselines = c.baselines;
    this.bestSync = c.bestSync;
    this.gameDate = c.gameDate;
    this.cup = c.cup;
    this.cupsFilled = c.cupsFilled;
    this.cupFullUntil = 0;
    this.inSync = false;
    this.phase = 'result';
    this.nextRound();
  }

  startGame() {
    // Fix the players now: everyone who has joined and is connected at this moment.
    const joined = this.slots.filter((s) => s.joined).map((s) => s.slot);
    const ready = this.readySlots;
    this.roster = null;
    // A lane dropped out after the plan was drawn: plan again for the players who are really here.
    if (ready.length !== joined.length) this.preparedPlan = null;
    this.roster = ready;
    this.phase = 'warmup'; // so activeSlots (and the plan) use the fixed list from here on
    this.playlist = this.preparedPlan ?? this.plan();
    this.preparedPlan = null;
    this.roundIndex = -1;
    this.history = [];
    this.totals = {};
    this.streaks = {};
    this.strokesTotal = {};
    this.titles = {};
    this.bestSync = 0;
    this.gameDate = new Date().toISOString();
    this.baselines = {};
    this.warmStrokes = {};
    this.cup = 0;
    this.cupsFilled = 0;
    this.cupFullUntil = 0;
    for (const s of this.activeSlots) {
      this.totals[s] = 0;
      this.streaks[s] = 0;
      this.strokesTotal[s] = 0;
      this.slotInfo(s).rower = 0;
    }
    if (this.settings.warmup) this.go('warmup');
    else {
      // No warm-up: use each person's numbers from their last warm-up, if this laptop has them.
      for (const slot of this.activeSlots) {
        this.persons(slot).forEach((name, i) => {
          const known = this.knownBaselines[baselineName(name)];
          if (known) this.baselines[personKey(slot, i)] = { ...known };
        });
      }
      this.nextRound();
    }
  }

  // ---------- warm-up ----------

  /** Warm-up strokes are kept per person. Strokes in the first few seconds of each turn are skipped. */
  private warmupStroke(e: StrokeEvent) {
    const half = this.warmupHalfMs();
    const turnStart = this.phaseStartMs + (this.warmSwapped && this.isPair(e.slot) ? half : 0);
    const settle = Math.min(10_000, half * 0.25);
    if (e.t < turnStart + settle) return;
    const info = this.slotInfo(e.slot);
    const key = personKey(e.slot, info.rower % this.persons(e.slot).length);
    (this.warmStrokes[key] ??= []).push(e);
  }
  /** Warm-up strokes counted so far for whoever is rowing on this slot now. */
  warmupStrokes(slot: Slot): number {
    const info = this.slotInfo(slot);
    return this.warmStrokes[personKey(slot, info.rower % this.persons(slot).length)]?.length ?? 0;
  }
  /** For a pair: the partner who is resting now. */
  restingName(slot: Slot): string | undefined {
    const p = this.persons(slot);
    return p.length > 1 ? p[(this.slotInfo(slot).rower + 1) % 2] : undefined;
  }
  private warmupHalfMs() {
    return (this.warmupDurationS * 1000) / 2;
  }
  /** Has the halfway SWAP of the warm-up happened? */
  get warmupSwapped(): boolean {
    return this.warmSwapped;
  }
  get anyPairs(): boolean {
    return this.activeSlots.some((s) => this.isPair(s));
  }

  private endWarmup() {
    for (const slot of this.activeSlots) {
      this.persons(slot).forEach((_, i) => {
        const key = personKey(slot, i);
        this.baselines[key] = computeBaseline(this.warmStrokes[key] ?? []);
        if (this.baselines[key].measured) this.knownBaselines[baselineName(this.persons(slot)[i])] = this.baselines[key];
      });
    }
    this.nextRound();
  }

  // ---------- objectives and breaks ----------

  private nextRound() {
    this.roundIndex++;
    const item = this.playlist[this.roundIndex];
    if (!item) return this.go('podium');
    if (item.kind === 'sleigh') {
      this.round = null;
      return this.go('sleigh');
    }
    this.roundLength = item.length ?? this.settings.objectiveLength;
    this.round = createRound(item.id, this.roundLength);
    this.roundDurationS = this.round.durationS / (this.fast ? config.fastFactor : 1);
    this.go('intro');
  }

  /** After the result: the leaderboard, unless this short game skips it this time. */
  private afterResult() {
    const item = this.currentItem;
    // After the last event: straight to the podium, so the drumroll is still a surprise.
    if (this.isLastObjective) return this.go('podium');
    if (item?.kind === 'objective' && item.leaderboard) return this.go('leaderboard');
    return this.nextRound();
  }

  /** Groups for the current objective (team: everybody; pairs: two pairs). */
  get groups(): Slot[][] | undefined {
    const it = this.currentItem;
    return it?.kind === 'objective' ? it.groups : undefined;
  }
  /** "Pair A" / "Pair B" / "Crew" for a slot in the current objective. */
  groupName(slot: Slot): string | undefined {
    const g = this.groups;
    if (!g || !this.round || this.round.mode === 'solo' || this.round.mode === 'versus') return undefined;
    const i = g.findIndex((m) => m.includes(slot));
    if (i < 0) return undefined;
    return this.round.mode === 'team' ? t.groups.crew : t.groups.pair(i);
  }

  /**
   * How much of the event so far this rower kept rowing (1 = all of it). Points are multiplied by it,
   * so stopping never pays. Not in Freeze and Micro Mayhem, where stopping is part of the game, and
   * not for an erg that lost its connection (not the rower's fault).
   */
  participation(slot: Slot): number {
    if (!this.round || PAUSE_EVENTS.has(this.round.id) || this.droppedNow.has(slot)) return 1;
    return activeFactor(this.liveStrokes[slot] ?? [], this.liveStartMs, this.now - this.livePausedMs);
  }

  /** The lane view of the live event, with the points as they will count (see participation). */
  liveView(slot: Slot) {
    const v = this.round!.liveView(slot);
    if (v.points === undefined) return v;
    return { ...v, points: Math.round(v.points * this.participation(slot)) };
  }

  private endRound(skipped = false, voided = false) {
    if (!this.round) return;
    const result = this.round.result();
    for (const s of this.activeSlots) {
      const r = result.perSlot[s];
      if (!r) continue;
      const strokes = this.liveStrokes[s]?.length ?? 0;
      if (voided || (strokes === 0 && !this.droppedNow.has(s))) {
        // Ended with S (void) or never rowed: no points.
        r.points = 0;
        r.hit = false;
        continue;
      }
      const f = this.participation(s);
      if (f < 0.999) {
        r.points = Math.round(r.points * f);
        if (f < 0.5) r.hit = false;
        if (f < 0.9) r.note = t.round.keptRowing(Math.round(f * 100));
      }
    }
    if (voided) {
      Object.assign(this, this.cupBefore);
      this.bestSync = this.syncBefore;
      this.cupFullUntil = 0;
      result.groups = undefined;
    } else this.applyGroups(result);
    for (const slot of this.activeSlots) {
      const r = result.perSlot[slot];
      if (!r) continue;
      if (voided || !this.liveStrokes[slot]?.length) Object.assign(r, { points: 0, hit: false, teamPoints: undefined, hitShare: 0, reactionS: null });
    }
    const ranksBefore = this.ranks();
    const dropped = this.activeSlots.filter((s) => this.droppedNow.has(s));
    // Personal bests (the objective's own points, without the streak bonus or double points).
    // Only full, fair runs count: not an event ended early with S, not an erg that lost its
    // connection during it, and not a bot or the keyboard rower.
    const bests: Record<number, BestCheck> = {};
    for (const s of this.activeSlots) {
      const r = result.perSlot[s];
      if (!r || skipped || dropped.includes(s) || !this.countsForRecords(s)) continue;
      const key = objectiveBestKey(this.rowerName(s), this.round.id, this.roundLength, this.settings.difficulty);
      bests[s] = checkBest(this.bests, key, r.points);
    }
    // The bonus round: the objective's points count double (shown doubled on the result screen too).
    const factor = this.pointsFactor;
    const bonus: Record<number, number> = {};
    for (const s of this.activeSlots) {
      const r = result.perSlot[s];
      if (!r || voided) continue;
      r.points *= factor;
      // A voided event (S) leaves the streaks as they were.
      this.streaks[s] = r.hit ? (this.streaks[s] ?? 0) + 1 : 0;
      bonus[s] = r.hit ? streakBonus(this.streaks[s]) : 0;
      this.totals[s] = (this.totals[s] ?? 0) + r.points + bonus[s];
    }
    const rowers = Object.fromEntries(this.activeSlots.map((s) => [s, this.rowerName(s)]));
    const ranksAfter = this.ranks();
    const awards = voided ? [] : roundAwards({ roundId: this.round.id, result, rowers, ranksBefore, ranksAfter, slots: [...this.activeSlots] });
    this.history.push({
      index: this.objectiveNumber - 1, roundId: this.round.id, roundName: this.round.name, mode: this.round.mode, result,
      rowers, streakBonus: bonus, bests, totalsAfter: { ...this.totals }, ranksBefore, ranksAfter, awards,
      double: factor > 1, length: this.roundLength,
      ...(voided ? { voided } : {}), ...(skipped ? { skipped } : {}), ...(dropped.length ? { dropped } : {}),
    });
    this.inSync = false;
    // The whistle: time's up.
    this.emit({ kind: 'sfx', name: 'whistle' });
    this.emit({ kind: 'voice', text: t.voice.timeUp, interrupt: true });
    // Rowing alone: cheer a new personal best out loud.
    if (this.activeSlots.length === 1 && bests[this.activeSlots[0]]?.isNew) this.emit({ kind: 'voice', text: t.voice.newBest });
    this.emit({ kind: 'sfx', name: 'bells' });
    this.emit({ kind: 'sfx', name: 'cheer' });
    this.go('result');
  }

  /**
   * Sounds that carry the energy without looking at the screen: a chime the first time each player
   * locks onto the current call, a sound when everyone is on target, and a tick in each of the last 5 seconds.
   */
  private liveSounds() {
    if (!this.round) return;
    this.strokeSync.tick(this.now);
    this.bestSync = Math.max(this.bestSync, this.strokeSync.count);
    const call = this.round.call();
    if (call !== this.lockedCall) {
      this.lockedCall = call;
      this.locked.clear();
    }
    for (const s of this.activeSlots) {
      if (this.round.liveView(s).status === 'idle') this.runs[s] = 0;
      if (this.locked.has(s)) continue;
      if (this.round.liveView(s).status === 'on') {
        this.locked.add(s);
        this.emit({ kind: 'sfx', name: 'chime' });
      }
    }
    // Everyone on target at once: a bright sound (at most every 8 s) and a banner on screen.
    const live = this.activeSlots.filter((s) => this.online[s]);
    const sync = live.length >= 2 && live.every((s) => this.round!.liveView(s).status === 'on');
    if (sync && !this.inSync && this.now - this.lastSyncSound > 8000) {
      this.lastSyncSound = this.now;
      this.emit({ kind: 'sfx', name: 'sync' });
    }
    this.inSync = sync;
    const left = Math.ceil(this.liveRemainingS);
    if (left <= 5 && left >= 1 && left !== this.lastTickSecond) {
      this.lastTickSecond = left;
      this.emit({ kind: 'sfx', name: 'tick' });
    }
  }

  /**
   * Team cup: fills while rowers are on target, faster the more of them are on target. When it is
   * full, the room celebrates, the count goes up and it starts again. It gives no points: it is a
   * shared goal for the whole room.
   */
  private cupTick() {
    const dtS = Math.min(0.5, Math.max(0, (this.now - this.lastCupMs) / 1000));
    this.lastCupMs = this.now;
    if (!this.settings.teamCup || !this.round) return;
    const live = this.activeSlots.filter((s) => this.online[s]);
    if (!live.length) return;
    const on = live.filter((s) => this.round!.liveView(s).status === 'on').length / live.length;
    const fillS = config.teamCupFillS / (this.fast ? config.fastFactor : 1);
    this.cup += (on * dtS) / fillS;
    if (this.cup >= 1) {
      this.cup = 0;
      this.cupsFilled++;
      this.cupFullUntil = this.now + 3000;
      this.emit({ kind: 'sfx', name: 'cheerCup' });
      this.emit({ kind: 'voice', text: t.voice.cupFull(this.cupsFilled) });
    }
  }

  /** Team and pairs objectives: half your own points plus half your group's average. */
  private applyGroups(result: RoundResult) {
    const mode = this.round?.mode;
    const groups = this.groups;
    if ((mode !== 'team' && mode !== 'pairs') || !groups?.length) return;
    const own = Object.fromEntries(Object.entries(result.perSlot).map(([s, r]) => [s, r.points]));
    const named = groups.map((members, i) => ({ name: mode === 'team' ? t.groups.crew : t.groups.pair(i), members }));
    const g = groupScores(own, named, mode);
    for (const [s, r] of Object.entries(result.perSlot)) {
      r.points = g.points[Number(s)] ?? r.points;
      r.teamPoints = g.team[Number(s)];
    }
    result.groups = g.groups.map((x) => ({ ...x, members: x.members as Slot[] }));
  }

  private onEnter(phase: Phase) {
    switch (phase) {
      case 'warmup':
        this.warmSwapped = false;
        this.emit({ kind: 'music', level: 'normal' });
        this.emit({ kind: 'voice', text: this.anyPairs ? t.voice.warmupPairs : t.voice.warmup });
        return;
      case 'sleigh': {
        // SWAP: on every slot with two names, the other person takes over.
        let swapped = false;
        for (const s of this.activeSlots) {
          if (this.isPair(s)) {
            this.slotInfo(s).rower = (this.slotInfo(s).rower + 1) % 2;
            swapped = true;
          }
        }
        this.emit({ kind: 'sfx', name: 'bells' });
        this.emit({ kind: 'music', level: 'normal' });
        this.emit({ kind: 'voice', text: swapped ? t.voice.sleighSwap : t.voice.sleigh });
        return;
      }
      case 'lobby':
        this.emit({ kind: 'music', level: 'normal' });
        return;
      case 'settings':
        this.preparedPlan = null; // players may have changed
        return;
      case 'intro':
        this.emit({ kind: 'sfx', name: TRANSITION_SFX[this.transition] });
        this.emit({ kind: 'music', level: 'duck' });
        // The voice waits until the transition's big moment is over (see tick), so the two don't fight.
        this.introVoiceDone = false;
        return;
      case 'countdown':
        this.beepsDone = 0;
        this.goPlayed = false;
        return;
      case 'live':
        this.livePausedMs = 0;
        this.runs = {};
        this.cupBefore = { cup: this.cup, cupsFilled: this.cupsFilled };
        this.syncBefore = this.bestSync;
        this.liveStrokes = {};
        this.liveStartMs = this.now;
        this.droppedNow.clear();
        this.locked.clear();
        this.lockedCall = '';
        this.lastTickSecond = 0;
        this.lastCupMs = this.now;
        if (!this.goPlayed) this.emit({ kind: 'sfx', name: 'go' });
        this.round!.start({
          slots: this.activeSlots,
          baselines: Object.fromEntries(this.activeSlots.map((s) => [s, this.baselineFor(s)])),
          tolerance: this.tolerance,
          closeBand: config.closeBandSpm,
          durationS: this.roundDurationS,
          timeScale: this.roundDurationS / this.round!.durationS,
          startMs: this.now,
          groups: this.groups,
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
        this.titles = assignTitles(this.activeSlots, this.history.filter(h => !h.voided), this.strokesTotal);
        this.nightBests = {};
        // The best game: only a full game (no event ended early) compares, and only with the same game.
        if (this.history.length && !this.history.some((h) => h.skipped)) {
          const id = gameBestId(
            this.history.map((h) => ({ id: h.roundId, length: h.length ?? this.settings.objectiveLength })),
            this.history.some((h) => h.double),
          );
          for (const s of this.activeSlots) {
            if (!this.countsForRecords(s) || this.history.some((h) => h.dropped?.includes(s))) continue;
            const key = nightBestKey(this.slotInfo(s).names, this.settings.difficulty, id);
            this.nightBests[s] = checkBest(this.bests, key, this.totals[s] ?? 0);
          }
        }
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
      case 'warmup': {
        // Pairs: the first person warms up for half the time, then SWAP.
        if (!this.warmSwapped && this.anyPairs && el * 1000 >= this.warmupHalfMs()) {
          this.warmSwapped = true;
          for (const s of this.activeSlots) if (this.isPair(s)) this.slotInfo(s).rower = 1;
          this.emit({ kind: 'sfx', name: 'bells' });
          this.emit({ kind: 'voice', text: t.voice.warmupSwap });
        }
        if (el >= this.warmupDurationS) this.endWarmup();
        break;
      }
      case 'sleigh':
        if (el >= this.sleighDurationS) this.nextRound();
        break;
      case 'intro':
        if (!this.settings.training && !this.introVoiceDone && el >= config.timing.introVoiceS) {
          this.introVoiceDone = true;
          if (this.round) this.emit({ kind: 'voice', interrupt: true, text: this.isBonusRound ? t.bonus.voice :
            this.settings.voicePack === 'computer' ? this.round.name : `${this.round.name}! ${this.round.rule}` });
        }
        // Wait for the voice to finish reading the card (a few seconds at most), so the countdown never cuts it off.
        if (el >= this.introSeconds && (this.settings.training || !this.voiceBusy() || el >= this.introSeconds + tm.introVoiceWaitS)) this.go('countdown');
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
        for (const s of this.activeSlots) if (!this.online[s]) this.droppedNow.add(s);
        this.round?.onTick(nowMs - this.livePausedMs);
        this.liveSounds();
        this.cupTick();
        if (el >= this.roundDurationS || this.round?.done?.()) this.endRound();
        break;
      case 'result':
        if (el >= this.resultSeconds) this.afterResult();
        break;
      case 'leaderboard':
        if (el >= this.boardSeconds) this.nextRound();
        break;
      case 'podium': {
        const step = Math.min(3, Math.floor(el / tm.podiumStepS));
        if (step > this.podiumStep) {
          this.podiumStep = step;
          if (step === 3) {
            this.emit({ kind: 'sfx', name: 'fanfare' });
            this.emit({ kind: 'sfx', name: 'cheerBig' });
            // Equal totals at the top: they win together.
            const places = sharedPlaces(this.totals, this.activeSlots);
            const winners = this.ranksEntries().filter((s) => places[s] === 1);
            if (winners.length) this.emit({ kind: 'voice', text: t.voice.winner(winners.map((s) => this.slotInfo(s).names).join(' and ')) });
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
