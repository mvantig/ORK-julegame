// ErgLab recorder: copies everything that goes into the game and everything that comes out, without
// changing what the game does. See docs/ERGLAB.md for the file format and how to read it.
//
// How it listens: it wraps the GameMachine's public commands on the instance (only calls from outside
// the game are logged, so a replay makes the same calls), taps raw PM5 packets through ErgManager.onRaw,
// and reads the game's outputs after each call. Nothing here may ever break or slow the game: every
// step is guarded, and when storage is slow the recorder drops its own data first and says so.

import type { ErgManager } from '../erg/manager';
import type { GameMachine, Phase, PlayerSlot, Settings } from '../game/machine';
import { resultsCsv } from '../game/csv';
import { seededRng } from '../game/rng';
import { SLOTS, type Slot } from '../erg/types';
import { Anonymizer, slotLabel } from './anon';
import { defaultStore, type ErgLabStore } from './store';
import { gzip, sessionFileName, sessionText, tarFiles } from './file';
import type { Entry, EntryType, ErgLabHeader, SessionMeta } from './types';
import { ERGLAB_FORMAT, ERGLAB_VERSION } from './types';

export type UploadResult = 'ok' | 'no-server' | 'off' | 'failed';
export type Uploader = (meta: SessionMeta, bytes: Uint8Array) => Promise<UploadResult>;

export interface ErgLabOptions {
  store?: ErgLabStore;
  /** Game clock (performance.now in the browser). */
  clock?: () => number;
  wallClock?: () => string;
  seedSource?: () => number;
  /** How often entries are written to storage (ms). 0 = only when flush() is called (tests). */
  flushMs?: number;
  uploader?: Uploader;
  app?: { version: string; built: string };
  device?: ErgLabHeader['device'];
}

/** Commands from outside the game that a replay must repeat, in order. */
const COMMANDS = ['setSlot', 'setOnline', 'updateSettings', 'press', 'startGame', 'addErg', 'removeErg', 'preparePlan', 'reshufflePlan'] as const;
const IN_GAME: Phase[] = ['warmup', 'intro', 'countdown', 'live', 'result', 'leaderboard', 'sleigh', 'podium'];
const KEEP_DAYS = 60;
/** A session with no game in it and shorter than this is not worth keeping. */
const MIN_EMPTY_SESSION_MS = 30_000;
/** Above this many unsaved entries (storage stuck), raw packets are dropped; far above it, everything. */
const SOFT_CAP = 100_000;
const HARD_CAP = 300_000;

export class ErgLab {
  /** Give this to the GameMachine: it is re-seeded at the start of each session so replays match. */
  readonly rng: () => number;
  private inner: () => number;
  private game: GameMachine | null = null;
  private ergs: ErgManager | null = null;
  private store: ErgLabStore;
  private clock: () => number;
  private wallClock: () => string;
  private seedSource: () => number;
  private uploader?: Uploader;
  private flushMs: number;
  private app: { version: string; built: string };
  private device: ErgLabHeader['device'];

  meta: SessionMeta | null = null;
  private t0 = 0;
  private buffer: Entry[] = [];
  private seq = 0;
  private depth = 0;
  private dropped = 0;
  private chain: Promise<unknown> = Promise.resolve();
  private timer: ReturnType<typeof setInterval> | null = null;
  private anon = new Anonymizer();
  private lastState = '';
  private lastPhase = '';
  private lastHistory = 0;
  private lastSecond = 0;
  private lastTick = 0;
  private slowestTickMs = 0;
  private conn: Record<number, string> = {};
  private detachDom: (() => void) | null = null;
  /** For the Settings screen: sessions on this laptop and how many still wait to upload. */
  summary = { sessions: 0, waiting: 0, upload: '' as UploadResult | '' };
  onSummary: () => void = () => {};

  constructor(opts: ErgLabOptions = {}) {
    this.store = opts.store ?? defaultStore();
    this.clock = opts.clock ?? (() => performance.now());
    this.wallClock = opts.wallClock ?? (() => new Date().toISOString());
    this.seedSource = opts.seedSource ?? (() => (Math.random() * 2 ** 32) >>> 0);
    this.uploader = opts.uploader;
    this.flushMs = opts.flushMs ?? 5000;
    this.app = opts.app ?? { version: 'dev', built: '' };
    this.device = opts.device ?? { screenW: 0, screenH: 0, dpr: 1, userAgent: '', host: '' };
    this.inner = seededRng(this.seedSource());
    this.rng = () => this.inner();
  }

  get recording(): boolean {
    return this.meta !== null;
  }

  private get settings(): Settings | null {
    return this.game?.settings ?? null;
  }

  // ---------- wiring ----------

  /** Start listening to this game. Call once, after the saved settings are loaded. */
  attach(game: GameMachine, ergs: ErgManager | null) {
    this.game = game;
    this.ergs = ergs;
    const g = game as unknown as Record<string, (...a: unknown[]) => unknown>;
    const wrap = (name: string, before: (args: unknown[]) => void) => {
      const orig = g[name].bind(game);
      g[name] = (...args: unknown[]) => {
        const outside = this.depth === 0;
        if (outside) this.guard(() => before(args));
        this.depth++;
        try {
          return orig(...args);
        } finally {
          this.depth--;
          if (outside) this.guard(() => this.afterCall(name, args));
        }
      };
    };
    for (const name of COMMANDS) wrap(name, (args) => this.beforeCommand(name, args));
    wrap('tick', (args) => this.input('k', args[0]));
    wrap('sample', (args) => this.input('sample', this.cleanSample(args[0] as Record<string, unknown>)));
    wrap('stroke', (args) => this.input('stroke', args[0]));
    const drain = game.drainEffects.bind(game);
    game.drainEffects = () => {
      const fx = drain();
      if (fx.length) this.guard(() => this.output('fx', this.anon.value(fx)));
      return fx;
    };
    // The intro card waits for the voice: the answer changes the game's timing, so it is an input.
    const busy = game.voiceBusy;
    game.voiceBusy = () => {
      const v = busy();
      this.input('vb', v);
      return v;
    };
    if (ergs) ergs.onRaw = (slot, p) => this.raw(slot, p.c, p.hex);
    this.lastPhase = game.phase;
    if (game.settings.erglab) this.startSession('app start');
    if (this.flushMs > 0 && typeof setInterval !== 'undefined') this.timer = setInterval(() => void this.flush(), this.flushMs);
    void this.housekeeping();
  }

  /** Keys, clicks, errors, tab and network changes from the page. Returns a function that stops listening. */
  attachDom(win: Window) {
    const phase = () => this.game?.phase;
    const onKey = (ev: KeyboardEvent) => {
      if (!this.meta) return;
      const el = ev.target as HTMLElement | null;
      const typing = !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes((el as HTMLInputElement).type)));
      // Letters typed into a name box are never kept: only that a key was typed there.
      const key = typing && ev.key.length === 1 ? 'char' : ev.key;
      this.input('key', { d: ev.type === 'keydown' ? 'down' : 'up', k: key, r: ev.repeat || undefined, el: el && el !== win.document.body ? describe(el, this.anon) : undefined, p: phase() });
    };
    const onPointer = (ev: PointerEvent) => {
      if (!this.meta) return;
      const w = win.innerWidth || 1, h = win.innerHeight || 1;
      this.input('ptr', { x: round3(ev.clientX / w), y: round3(ev.clientY / h), b: ev.button, pt: ev.pointerType, el: describe(ev.target as HTMLElement, this.anon), p: phase() });
    };
    const onError = (ev: ErrorEvent) => this.output('err', { msg: this.anon.text(String(ev.message).slice(0, 300)), src: ev.filename?.split('/').pop(), line: ev.lineno });
    const onReject = (ev: PromiseRejectionEvent) => this.output('err', { msg: this.anon.text(String((ev.reason as Error)?.message ?? ev.reason).slice(0, 300)), kind: 'promise' });
    const onVis = () => this.output('env', { visible: win.document.visibilityState === 'visible' });
    const onOnline = () => this.output('env', { online: win.navigator.onLine });
    const onHide = () => void this.flush();
    win.addEventListener('keydown', onKey, true);
    win.addEventListener('keyup', onKey, true);
    win.addEventListener('pointerdown', onPointer, true);
    win.addEventListener('error', onError);
    win.addEventListener('unhandledrejection', onReject);
    win.document.addEventListener('visibilitychange', onVis);
    win.addEventListener('online', onOnline);
    win.addEventListener('offline', onOnline);
    win.addEventListener('pagehide', onHide);
    this.detachDom = () => {
      win.removeEventListener('keydown', onKey, true);
      win.removeEventListener('keyup', onKey, true);
      win.removeEventListener('pointerdown', onPointer, true);
      win.removeEventListener('error', onError);
      win.removeEventListener('unhandledrejection', onReject);
      win.document.removeEventListener('visibilitychange', onVis);
      win.removeEventListener('online', onOnline);
      win.removeEventListener('offline', onOnline);
      win.removeEventListener('pagehide', onHide);
    };
    return this.detachDom;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.detachDom?.();
  }

  // ---------- recording ----------

  private guard(fn: () => void) {
    try {
      fn();
    } catch (e) {
      // ErgLab must never take the game down with it.
      if (typeof console !== 'undefined') console.warn('[ErgLab]', e);
    }
  }

  private push(type: EntryType, data: unknown) {
    if (!this.meta) return;
    if (this.buffer.length >= SOFT_CAP && (type === 'raw' || this.buffer.length >= HARD_CAP)) {
      this.dropped++;
      return;
    }
    this.buffer.push([Math.round(this.clock() - this.t0), type, data]);
  }

  private input(type: EntryType, data: unknown) {
    this.push(type, data);
  }

  private output(type: EntryType, data: unknown) {
    this.push(type, data);
  }

  private raw(slot: Slot, c: string, hex: string) {
    if (!this.meta) return;
    // Stored as plain hex without spaces (the adapter sends "0a 1b ..."); hexToDataView reads both.
    let h = hex.replace(/[^0-9a-f]/gi, '').toLowerCase();
    // Heart rate sits in byte 6 of packet 0x0032: blank it unless the host switched heart rate on.
    if (c === '0032' && !this.settings?.erglabHeartRate && h.length >= 14) h = h.slice(0, 12) + 'ff' + h.slice(14);
    this.push('raw', { s: slot, c, h });
  }

  private cleanSample(s: Record<string, unknown>) {
    if (this.settings?.erglabHeartRate || s.heartRate === undefined) return s;
    const { heartRate: _hr, ...rest } = s;
    return rest;
  }

  private beforeCommand(name: string, args: unknown[]) {
    const game = this.game!;
    if (!this.meta) return;
    this.anon.update(game.slots, [game.settings.myName]);
    if (name === 'setOnline' && game.online[args[0] as number] === args[1]) return; // called 10 times a second
    if (name === 'preparePlan' && game.preparedPlan) return; // only a fresh plan uses the dice
    if (name === 'press' && (game.phase === 'title' || game.phase === 'lobby' || game.phase === 'settings')) {
      const state = JSON.stringify(this.personalState());
      if (state !== this.lastState) {
        this.lastState = state;
        this.input('state', JSON.parse(state));
      }
    }
    let a = args;
    if (name === 'setSlot') {
      const [slot, patch] = args as [Slot, Partial<PlayerSlot>];
      // Each key typed into a name box changes the name: keep only its shape (one person or a pair).
      a = [slot, patch.names !== undefined ? { ...patch, names: slotLabel({ slot, names: patch.names }) } : patch];
    } else a = this.anon.value(args);
    this.input('call', { m: name, a });
  }

  /** Personal bests and remembered warm-ups of the people on the ergs now (nobody else's). */
  private personalState() {
    const game = this.game!;
    const pick = <T>(rec: Record<string, T>) => {
      const out: Record<string, T> = {};
      for (const [k, v] of Object.entries(rec)) {
        const a = this.anon.text(k);
        if (a !== k) out[a] = v;
      }
      return out;
    };
    return { bests: pick(game.bests), knownBaselines: pick(game.knownBaselines) };
  }

  private afterCall(name: string, args: unknown[]) {
    const game = this.game!;
    if (name === 'updateSettings') {
      const on = game.settings.erglab;
      if (!on && this.meta) this.discard();
      else if (on && !this.meta) this.startSession('switched on');
    }
    if (name === 'tick') this.afterTick(args[0] as number);
    this.checkOutputs();
  }

  private afterTick(now: number) {
    const game = this.game!;
    if (!this.meta) return;
    if (this.lastTick) this.slowestTickMs = Math.max(this.slowestTickMs, now - this.lastTick);
    this.lastTick = now;
    // PM5 connection changes, as they happen.
    if (this.ergs) {
      for (const slot of SLOTS) {
        const pm = this.ergs.pm5(slot);
        const st = pm ? pm.status : '';
        if ((this.conn[slot] ?? '') !== st) {
          this.conn[slot] = st;
          if (pm) this.output('conn', { s: slot, status: st, ms: st === 'connected' ? Math.round(pm.connectMs) : undefined, label: pm.label });
        }
      }
    }
    if (now - this.lastSecond < 1000) return;
    this.lastSecond = now;
    const pps: Record<number, number> = {};
    if (this.ergs) for (const slot of SLOTS) {
      const p = this.ergs.packets[slot];
      if (p && this.ergs.adapters[slot]) pps[slot] = Math.round(p.perSecond * 10) / 10;
    }
    this.output('health', { pps, slowTickMs: Math.round(this.slowestTickMs), buffered: this.buffer.length, dropped: this.dropped || undefined });
    this.slowestTickMs = 0;
    if (game.phase === 'live' && game.round) {
      this.anon.update(game.slots, [game.settings.myName]);
      const lanes: Record<number, unknown> = {};
      for (const slot of game.activeSlots) lanes[slot] = this.anon.value(game.liveView(slot));
      this.output('lanes', { round: game.round.id, totals: { ...game.totals }, lanes, inSync: game.inSync || undefined });
    }
  }

  private checkOutputs() {
    const game = this.game!;
    if (!this.meta) {
      this.lastPhase = game.phase;
      return;
    }
    const key = `${game.phase}|${game.paused}|${game.roundIndex}`;
    if (key !== this.lastPhase) {
      const before = this.lastPhase.split('|')[0] as Phase;
      this.lastPhase = key;
      this.output('phase', { phase: game.phase, paused: game.paused || undefined, idx: game.roundIndex, round: game.round?.id, item: game.currentItem?.kind });
      if (game.phase === 'warmup' || ((game.phase === 'intro' || game.phase === 'sleigh') && !IN_GAME.includes(before))) {
        if (!this.meta.gameStarted) {
          this.meta.gameStarted = true;
          this.meta.ergs = game.activeSlots.length;
          this.meta.pm5s = game.activeSlots.filter((s) => game.slotInfo(s).mode === 'pm5').length;
        }
      }
      if (game.phase === 'podium' && !this.meta.podium) {
        this.meta.podium = true;
        this.anon.update(game.slots, [game.settings.myName]);
        this.output('final', this.anon.value({
          totals: game.totals, titles: game.titles, cupsFilled: game.cupsFilled, nightBests: game.nightBests, csv: resultsCsv(game),
        }));
      }
      // Back in the lobby after a game (finished or stopped): that game's session is complete.
      if (game.phase === 'lobby' && IN_GAME.includes(before)) {
        this.endSession(before === 'podium' ? 'after podium' : 'stopped mid-game');
        if (game.settings.erglab) this.startSession('next game');
        return;
      }
    }
    if (game.history.length < this.lastHistory) this.lastHistory = 0;
    while (game.history.length > this.lastHistory) {
      this.anon.update(game.slots, [game.settings.myName]);
      this.output('round', this.anon.value(game.history[this.lastHistory]));
      this.lastHistory++;
    }
  }

  // ---------- sessions ----------

  private startSession(reason: string) {
    const game = this.game!;
    const seed = this.seedSource();
    this.inner = seededRng(seed);
    this.t0 = this.clock();
    this.buffer = [];
    this.seq = 0;
    this.dropped = 0;
    this.lastState = '';
    this.lastHistory = game.history.length;
    this.lastPhase = `${game.phase}|${game.paused}|${game.roundIndex}`;
    this.lastSecond = 0;
    this.lastTick = 0;
    this.conn = {};
    this.anon.update(game.slots, [game.settings.myName]);
    const personal = this.personalState();
    this.lastState = JSON.stringify(personal);
    const header: ErgLabHeader = {
      format: ERGLAB_FORMAT,
      version: ERGLAB_VERSION,
      id: newId(),
      startedAt: this.wallClock(),
      t0: this.t0,
      seed,
      app: this.app,
      device: this.device,
      heartRate: !!game.settings.erglabHeartRate,
      fast: game.fast,
      start: {
        phase: game.phase,
        phaseStartMs: game.phaseStartMs,
        settings: this.anon.value({ ...game.settings }),
        slots: game.slots.map((s) => ({ ...s, names: slotLabel(s) })),
        online: { ...game.online },
        preparedPlan: game.preparedPlan ? structuredClone(game.preparedPlan) : null,
        ...personal,
      },
    };
    this.meta = {
      id: header.id, startedAt: header.startedAt, status: 'recording', entries: 0, bytes: 0,
      gameStarted: false, podium: false, ergs: 0, pm5s: 0, uploaded: false, uploadTries: 0, header,
    };
    this.output('env', { start: reason });
    const meta = structuredClone(this.meta);
    this.enqueue(() => this.store.putMeta(meta));
  }

  private endSession(reason: string) {
    const meta = this.meta;
    if (!meta) return;
    this.output('end', reason);
    this.writeBuffer();
    meta.status = 'done';
    meta.endReason = reason;
    meta.endedAt = this.wallClock();
    this.meta = null;
    const duration = Date.parse(meta.endedAt) - Date.parse(meta.startedAt);
    const keep = meta.gameStarted || !(duration < MIN_EMPTY_SESSION_MS);
    const done = structuredClone(meta);
    this.enqueue(() => (keep ? this.store.putMeta(done) : this.store.remove(done.id)));
    if (keep) void this.uploadPending();
  }

  /** Recording switched off: the current session is thrown away, as the lobby notice promises. */
  private discard() {
    const id = this.meta?.id;
    this.meta = null;
    this.buffer = [];
    if (id) this.enqueue(() => this.store.remove(id));
    void this.refreshSummary();
  }

  private writeBuffer() {
    const meta = this.meta;
    if (!meta || !this.buffer.length) return;
    if (this.dropped) {
      this.buffer.push([Math.round(this.clock() - this.t0), 'env', { dropped: this.dropped }]);
      this.dropped = 0;
    }
    const lines = this.buffer.map((e) => JSON.stringify(e)).join('\n');
    meta.entries += this.buffer.length;
    meta.bytes += lines.length + 1;
    this.buffer = [];
    const seq = this.seq++;
    const copy = structuredClone(meta);
    this.enqueue(async () => {
      await this.store.addChunk(copy.id, seq, lines);
      await this.store.putMeta(copy);
    });
  }

  private enqueue(job: () => Promise<unknown>) {
    this.chain = this.chain.then(job).catch((e) => {
      if (typeof console !== 'undefined') console.warn('[ErgLab] storage', e);
    });
    return this.chain;
  }

  /** Save what is buffered now. Runs every few seconds by itself. */
  async flush() {
    this.guard(() => this.writeBuffer());
    await this.chain;
  }

  /** On start: close sessions left open by a crash or a closed tab, delete old ones, upload what waits. */
  private async housekeeping() {
    await this.enqueue(async () => {
      const now = Date.parse(this.wallClock());
      for (const m of await this.store.list()) {
        if (m.id === this.meta?.id) continue;
        if (now - Date.parse(m.startedAt) > KEEP_DAYS * 864e5) await this.store.remove(m.id);
        else if (m.status === 'recording') await this.store.putMeta({ ...m, status: 'done', endReason: 'app closed' });
      }
    });
    await this.uploadPending();
  }

  private uploading: Promise<void> | null = null;
  /** Goes up on "Delete all": uploads that were on their way then must not bring sessions back. */
  private epoch = 0;
  /** Send every finished session that has not gone yet. Safe to call often: one run at a time. */
  async uploadPending(): Promise<void> {
    while (this.uploading) await this.uploading;
    this.uploading = this.uploadRun();
    try {
      await this.uploading;
    } finally {
      this.uploading = null;
    }
  }

  private async uploadRun() {
    await this.chain;
    if (!this.uploader) return this.refreshSummary();
    try {
      const metas = (await this.store.list()).filter((m) => m.status === 'done' && !m.uploaded && m.uploadTries < 20);
      for (const m of metas.sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
        const bytes = await gzip(sessionText(m.header, await this.store.chunks(m.id)));
        const epoch = this.epoch;
        const r = await this.uploader(m, bytes).catch(() => 'failed' as const);
        this.summary.upload = r;
        // Write the result only if the session was not deleted while the upload was on its way.
        if (r === 'ok' || r === 'failed') {
          await this.enqueue(async () => {
            if (epoch !== this.epoch || !(await this.store.list()).some((x) => x.id === m.id)) return;
            await this.store.putMeta(r === 'ok' ? { ...m, uploaded: true } : { ...m, uploadTries: m.uploadTries + 1 });
          });
        }
        if (epoch !== this.epoch) break;
        if (r !== 'ok') break; // no server here, uploads off, or offline: try again later
      }
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('[ErgLab] upload', e);
    }
    return this.refreshSummary();
  }

  async refreshSummary() {
    try {
      const all = await this.store.list();
      this.summary.sessions = all.length;
      this.summary.waiting = all.filter((m) => m.status === 'done' && !m.uploaded).length;
      this.onSummary();
    } catch { /* not important */ }
  }

  // ---------- files ----------

  /** The current session so far (or the newest saved one) as a .erglab file. */
  async file(): Promise<{ name: string; bytes: Uint8Array } | null> {
    await this.flush();
    const id = this.meta?.id ?? (await this.store.list()).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0]?.id;
    if (!id) return null;
    const meta = this.meta?.id === id ? this.meta : (await this.store.list()).find((m) => m.id === id)!;
    const bytes = await gzip(sessionText(meta.header, await this.store.chunks(id)));
    return { name: sessionFileName(meta.header), bytes };
  }

  /** The newest finished session that had a game in it (what the podium button saves after "again"). */
  async lastGameFile(): Promise<{ name: string; bytes: Uint8Array } | null> {
    await this.flush();
    if (this.meta?.gameStarted) return this.file();
    const m = (await this.store.list()).filter((x) => x.gameStarted).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    if (!m) return this.file();
    return { name: sessionFileName(m.header), bytes: await gzip(sessionText(m.header, await this.store.chunks(m.id))) };
  }

  /**
   * Every game on this laptop (sessions where a game started), packed in one .tar of .erglab files.
   * The podium button only saves the newest game; this gets a whole club night at once.
   */
  async allGamesFile(): Promise<{ name: string; bytes: Uint8Array; count: number } | null> {
    await this.flush();
    const all = (await this.store.list()).sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const games = all.filter((m) => m.gameStarted || (m.id === this.meta?.id && this.meta.gameStarted));
    if (!games.length) return null;
    const files: { name: string; bytes: Uint8Array }[] = [];
    for (const m of games) {
      const header = this.meta?.id === m.id ? this.meta.header : m.header;
      files.push({ name: sessionFileName(header), bytes: await gzip(sessionText(header, await this.store.chunks(m.id))) });
    }
    const day = new Date().toISOString().slice(0, 10);
    return { name: `erglab-all-games-${day}.tar`, bytes: tarFiles(files), count: files.length };
  }

  /** "Delete all ErgLab data": every session on this laptop, then a fresh one if recording is on. */
  async deleteAll() {
    const recording = !!this.meta;
    this.meta = null;
    this.buffer = [];
    this.epoch++;
    await this.enqueue(async () => {
      for (const m of await this.store.list()) await this.store.remove(m.id);
    });
    if (recording && this.game?.settings.erglab) this.startSession('after delete');
    await this.refreshSummary();
  }
}

function describe(el: HTMLElement | null, anon: Anonymizer) {
  if (!el || !el.tagName) return undefined;
  const hit = (el.closest?.('button, a, input, select, textarea, label, [role="button"], .tile, .lane, .pod') as HTMLElement | null) ?? el;
  const tag = hit.tagName.toLowerCase();
  const cls = typeof hit.className === 'string' && hit.className ? hit.className.split(/\s+/).slice(0, 3).join(' ') : undefined;
  const formField = tag === 'input' || tag === 'textarea' || tag === 'select';
  const text = formField ? undefined : anon.text((hit.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)) || undefined;
  return { tag, cls, text, type: formField ? (hit as HTMLInputElement).type : undefined };
}

const round3 = (x: number) => Math.round(x * 1000) / 1000;

function newId(): string {
  const c = globalThis.crypto;
  if (c?.randomUUID) return c.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
