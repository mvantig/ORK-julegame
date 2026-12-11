// Club-night reliability (ChatGPT review, 5 Dec 2026): PM5 connections that can be called off, the
// players fixed at Start, dropouts, one split for display and scoring, keyboard-safe plans, fair records.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Pm5BleAdapter } from '../src/erg/pm5/adapter';
import { Pm5Decoder } from '../src/erg/pm5/decoder';
import { hexToDataView } from '../src/erg/pm5/parser';
import type { Slot, StrokeEvent } from '../src/erg/types';
import { gameBestId } from '../src/game/bests';
import { GameMachine } from '../src/game/machine';
import { createRound } from '../src/game/rounds';
import { hasEvent, planFixed, planSeconds } from '../src/game/session';
import { simulateGame } from '../src/game/simulate';
import { config } from '../src/config';
import { DEFAULT_BASELINE } from '../src/game/baseline';
import { hex, status1, stroke, stroke2 } from './pm5Encode';

const dv = (b: number[]) => hexToDataView(hex(b));

// ---------- a fake PM5 for Web Bluetooth ----------
function fakePm5() {
  const ch = () => ({
    value: undefined, writeValue: vi.fn(async () => {}), startNotifications: vi.fn(async () => {}),
    addEventListener: vi.fn(), removeEventListener: vi.fn(),
  });
  const server = { getPrimaryService: vi.fn(async () => ({ getCharacteristic: vi.fn(async () => ch()) })) };
  const gatt = { connected: false, connect: vi.fn(async () => { gatt.connected = true; return server; }), disconnect: vi.fn(() => { gatt.connected = false; }) };
  return { id: 'pm5-a', name: 'PM5 430000001', gatt, addEventListener: vi.fn(), removeEventListener: vi.fn() };
}

afterEach(() => vi.unstubAllGlobals());

describe('PM5 connection attempts can be called off', () => {
  it('a chooser answer that arrives after the tile was switched off does not connect', async () => {
    const device = fakePm5();
    let pick!: (d: unknown) => void;
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('navigator', { bluetooth: { requestDevice: () => new Promise((r) => (pick = r)) } });
    const a = new Pm5BleAdapter(1 as Slot);
    const attempt = a.connect();
    expect(a.status).toBe('connecting');
    a.disconnect(); // the coach switched the tile off while the chooser was open
    pick(device);   // ...and then a PM5 was picked anyway
    await expect(attempt).rejects.toMatchObject({ name: 'AbortError' });
    expect(device.gatt.connect).not.toHaveBeenCalled();
    expect(a.status).toBe('disconnected');
  });

  it('switching off while Bluetooth is connecting closes the link again', async () => {
    const device = fakePm5();
    let open!: () => void;
    device.gatt.connect = vi.fn(() => new Promise((r) => (open = () => { device.gatt.connected = true; r(undefined as never); })));
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => device } });
    const a = new Pm5BleAdapter(1 as Slot);
    const attempt = a.connect();
    await vi.waitFor(() => expect(device.gatt.connect).toHaveBeenCalled());
    a.disconnect();
    open();
    await expect(attempt).rejects.toMatchObject({ name: 'AbortError' });
    expect(device.gatt.connected).toBe(false);
    expect(a.status).toBe('disconnected');
  });

  it('a normal connection still works', async () => {
    const device = fakePm5();
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('navigator', { bluetooth: { requestDevice: async () => device } });
    const a = new Pm5BleAdapter(1 as Slot);
    await a.connect();
    expect(a.status).toBe('connected');
  });
});

// ---------- the players are fixed at Start ----------
function lobbyWithBots(n: number, settings = {}) {
  const g = new GameMachine({
    fast: true, rng: () => 0.4, settings: { warmup: false, order: 'christmasMix', ...settings },
    initialSlots: Array.from({ length: n }, () => ({ mode: 'bot' as const, joined: true })),
  });
  g.press('space'); // title → lobby
  g.press('space'); // lobby → settings
  return g;
}
const toLive = (g: GameMachine) => {
  for (let i = 0; i < 10 && g.phase !== 'live'; i++) g.press('skip');
};

describe('the players are fixed at Start', () => {
  it('a joined erg that is offline at Start sits the game out, and the screen says so', () => {
    const g = lobbyWithBots(3);
    g.setOnline(2, false);
    expect(g.leftOut).toEqual([2]);
    expect(g.readySlots).toEqual([1, 3]);
    g.press('space'); // start
    expect(g.activeSlots).toEqual([1, 3]);
    g.setOnline(2, true); // reconnecting later does not add it halfway through
    expect(g.activeSlots).toEqual([1, 3]);
    expect(Object.keys(g.totals).map(Number)).toEqual([1, 3]);
  });

  it('cannot start with no erg connected', () => {
    const g = lobbyWithBots(2);
    g.setOnline(1, false);
    g.setOnline(2, false);
    g.press('space');
    expect(g.phase).toBe('settings');
  });

  it('back in the lobby, everyone who joined is listed again', () => {
    const g = lobbyWithBots(2);
    g.setOnline(2, false);
    g.press('space');
    g.press('escape');
    g.press('escape');
    expect(g.phase).toBe('lobby');
    expect(g.activeSlots).toEqual([1, 2]);
  });
});

describe('an erg that drops out during an event', () => {
  it('is marked on the result and gets no personal record for it', () => {
    const g = lobbyWithBots(2);
    g.recordTestRowers = true;
    g.press('space');
    toLive(g);
    expect(g.phase).toBe('live');
    let now = g.now;
    g.tick((now += 100));
    g.setOnline(2, false);
    g.tick((now += 100));
    g.setOnline(2, true);
    while (g.phase === 'live') g.tick((now += 500));
    const h = g.history[0];
    expect(h.dropped).toEqual([2]);
    expect(h.bests?.[2]).toBeUndefined();
    expect(h.bests?.[1]).toBeDefined();
  });
});

// ---------- one split for the bar, the colour and the points ----------
describe('split events show the split they score', () => {
  it('a newer monitor split after the stroke does not change the stroke, and the bar shows the scored split', () => {
    const strokes: StrokeEvent[] = [];
    const d = new Pm5Decoder(1, () => {}, (e) => strokes.push(e));
    d.waitForStatus = true;
    d.handle('0032', dv(status1({ elapsedCs: 1, rate: 20, paceCs: 12000 })), 0);       // 2:00.0
    d.handle('0035', dv(stroke({ elapsedCs: 100, driveCs: 90, recCs: 160, count: 5 })), 1000);
    d.handle('0036', dv(stroke2({ elapsedCs: 100, powerW: 300, count: 5 })), 1040);
    d.handle('0032', dv(status1({ elapsedCs: 2, rate: 22, paceCs: 12100 })), 1200);    // 2:01.0: carried by this stroke
    expect(strokes).toHaveLength(1);
    expect(strokes[0].paceS500).toBeCloseTo(121);
    d.handle('0032', dv(status1({ elapsedCs: 3, rate: 22, paceCs: 11500 })), 1700);    // monitor moves on: 1:55.0
    expect(strokes[0].paceS500).toBeCloseTo(121);

    // Split Sniper with a 2:01 target: the stroke counts, and the lane's bar, colour and big number say the same.
    const r = createRound('splitSniper', 'normal');
    r.start({
      slots: [1], baselines: { 1: { ...DEFAULT_BASELINE, splitS500: 121, measured: true } }, tolerance: 1, closeBand: 2,
      durationS: 45, timeScale: 1, startMs: -60_000, rng: () => 0.5, emit: () => {},
    });
    r.onTick(1250);
    r.onStroke({ ...strokes[0], t: 1200 });
    const v = r.liveView(1);
    expect(v.gauge?.value).toBeCloseTo(121);
    expect(v.big).toEqual({ kind: 'split', value: strokes[0].paceS500 });
    expect(v.status).toBe('on');
  });
});

// ---------- the plan shown is the plan played ----------
describe('session plans', () => {
  it('a session with only breaks has no event: it plays a surprise mix instead of an empty podium', () => {
    expect(hasEvent(['sleigh'])).toBe(false);
    expect(hasEvent(['sleigh', 'hitTheRate'])).toBe(true);
    const g = new GameMachine({ rng: () => 0.3, settings: { order: 'mine', myItems: ['sleigh'], myName: '' } });
    expect(g.plan().some((i) => i.kind === 'objective')).toBe(true);
  });

  it('the time estimate matches the game: after the last event it goes straight to the podium', () => {
    const plan = planFixed(['hitTheRate'], { players: [1], minutes: 10, rng: () => 0 });
    expect(plan[0]).toMatchObject({ leaderboard: true });
    const run = simulateGame({ seed: 3, bots: ['steady'], settings: { order: 'mine', myItems: ['hitTheRate'], warmup: true } });
    expect(run.game.phase).toBe('podium');
    const expected = planSeconds(plan, 'normal', 10) - config.timing.podiumS;
    const played = (run.game.phaseStartMs - run.startedAtMs) / 1000;
    expect(Math.abs(played - expected)).toBeLessThan(1.5);
  });

  it('saved-session cards are timed with the players who are here', () => {
    const one = new GameMachine({ settings: { warmup: true }, initialSlots: [{ mode: 'bot', joined: true }] });
    const four = new GameMachine({ settings: { warmup: true }, initialSlots: Array.from({ length: 4 }, () => ({ mode: 'bot' as const, joined: true })) });
    const items = ['tugOfWar:long'];
    // Alone, Tug of War is swapped for its solo version, which has its own length.
    const solo = createRound('hitTheRate', 'long').durationS;
    const tug = createRound('tugOfWar', 'long').durationS;
    expect(four.planDurationS(items) - one.planDurationS(items)).toBeCloseTo(tug - solo);
    expect(one.planDurationS(['sleigh'])).toBe(0);
  });
});

// ---------- fair records ----------
describe('personal records', () => {
  it('a test run with bots saves no records', () => {
    const g = lobbyWithBots(1);
    g.press('space');
    toLive(g);
    g.press('skip');
    expect(g.history[0].bests).toEqual({});
    expect(Object.keys(g.bests)).toEqual([]);
  });

  it('an event ended early with S is not a record, and neither is that game', () => {
    const g = lobbyWithBots(1);
    g.recordTestRowers = true;
    g.press('space');
    toLive(g);
    g.press('skip');
    expect(g.history[0].skipped).toBe(true);
    expect(g.history[0].bests).toEqual({});
  });

  it('a whole game only compares with the same events, lengths and double points', () => {
    const a = gameBestId([{ id: 'hitTheRate', length: 'normal' }, { id: 'freeze', length: 'normal' }], true);
    expect(gameBestId([{ id: 'hitTheRate', length: 'normal' }, { id: 'freeze', length: 'normal' }], false)).not.toBe(a);
    expect(gameBestId([{ id: 'hitTheRate', length: 'long' }, { id: 'freeze', length: 'normal' }], true)).not.toBe(a);
    expect(gameBestId([{ id: 'freeze', length: 'normal' }, { id: 'hitTheRate', length: 'normal' }], true)).not.toBe(a);

    // Two different surprise mixes of the same length don't share a best game.
    const settings = { gameMinutes: 10, order: 'random' };
    const first = simulateGame({ seed: 1, bots: ['steady'], settings, fast: true });
    const second = simulateGame({ seed: 2, bots: ['steady'], settings, fast: true, bests: { ...first.game.bests } });
    expect(first.game.history.map((h) => h.roundId)).not.toEqual(second.game.history.map((h) => h.roundId));
    expect(second.game.nightBests[1].prev).toBeUndefined();
  });

  it('old best-game records stay in storage untouched', () => {
    const old = { 'night:kari:10:normal': 4321 };
    const run = simulateGame({ seed: 4, bots: ['steady'], settings: { order: 'christmasMix' }, fast: true, bests: old });
    expect(run.game.bests['night:kari:10:normal']).toBe(4321);
  });
});
