// ErgLab (16 Dec 2026): the recorder keeps every input and output of a game, without names, and a replay
// of the inputs rebuilds the same game. See docs/ERGLAB.md.
import { describe, expect, it } from 'vitest';
import { ErgManager } from '../src/erg/manager';
import type { Slot } from '../src/erg/types';
import { ErgLab, type Uploader } from '../src/erglab/recorder';
import { MemoryStore } from '../src/erglab/store';
import { gzip, parseSession, readSessionFile, sessionText } from '../src/erglab/file';
import { replaySession } from '../src/erglab/replay';
import { Anonymizer } from '../src/erglab/anon';
import { GameMachine, type Settings } from '../src/game/machine';
import { seededRng } from '../src/game/rng';

const START = Date.UTC(2026, 11, 16, 18, 0, 0);

/** A club night the way the app runs it: bots row, the clock ticks 10 times a second, ErgLab listens. */
function clubNight(opts: { names: string[]; fast?: boolean; settings?: Partial<Settings>; uploader?: Uploader; store?: MemoryStore; again?: boolean }) {
  let now = 1000;
  let seeds = 11;
  const store = opts.store ?? new MemoryStore();
  const lab = new ErgLab({ store, clock: () => now, wallClock: () => new Date(START + now).toISOString(), seedSource: () => seeds++, flushMs: 0, uploader: opts.uploader });
  const game = new GameMachine({ rng: lab.rng, fast: opts.fast ?? true, settings: { gameMinutes: 6, ...opts.settings } });
  // The voice "talks" now and then: the intro card waits for it, so its answers change the timing.
  game.voiceBusy = () => now % 2300 < 900;
  opts.names.forEach((n, i) => game.setSlot((i + 1) as Slot, { mode: 'bot', names: n }));
  const ergs = new ErgManager(game, seededRng(99)); // bots use their own dice, as in the app
  ergs.sync();
  lab.attach(game, ergs);
  const run = (ms: number) => {
    const end = now + ms;
    while (now < end) {
      now += 100;
      ergs.step(now);
      game.tick(now);
      game.drainEffects();
    }
  };
  game.tick(now);
  game.press('space'); // title -> lobby
  run(15000); // bots row their join strokes
  game.press('space'); // lobby -> settings
  game.reshufflePlan(); // the dice button
  game.preparePlan();
  game.press('space'); // start
  let waited = 0;
  while (game.phase !== 'podium' && waited < 30 * 60000) { run(1000); waited += 1000; }
  run(12000);
  if (opts.again !== false) {
    game.press('escape'); // "Play again": back to the lobby ends the session
    run(500);
  }
  return { lab, game, store, run, now: () => now };
}

async function sessionsOf(store: MemoryStore) {
  const out = [];
  for (const m of await store.list()) out.push({ meta: m, ...parseSession(sessionText(m.header, await store.chunks(m.id))) });
  return out.sort((a, b) => a.meta.startedAt.localeCompare(b.meta.startedAt));
}

describe('ErgLab recorder', () => {
  it('records a whole game, and replaying its inputs gives the same scores', async () => {
    const { lab, game, store } = clubNight({ names: ['Kari & Ola', 'Øystein', 'Mia'] });
    await lab.flush();
    const [first] = await sessionsOf(store);
    expect(first.meta.status).toBe('done');
    expect(first.meta.endReason).toBe('after podium');
    expect(first.meta.gameStarted).toBe(true);
    expect(first.meta.podium).toBe(true);
    expect(first.meta.ergs).toBe(3);
    const types = new Set(first.entries.map((e) => e[1]));
    for (const t of ['k', 'sample', 'stroke', 'call', 'vb', 'fx', 'phase', 'lanes', 'round', 'final', 'health', 'end']) expect(types).toContain(t);

    const replay = replaySession(first.header, first.entries);
    expect(replay.check.firstDifference).toBeUndefined();
    expect(replay.check.ok).toBe(true);
    expect(replay.check.rounds).toBe(game.history.length);
    expect(replay.check.rounds).toBeGreaterThan(2);
    // Same final scores, slot by slot.
    expect(replay.game.history.at(-1)!.totalsAfter).toEqual(game.history.at(-1)!.totalsAfter);
  });

  it('replays a full-length game with pairs, Sleigh breaks and no warm-up the same way', async () => {
    const { lab, game, store } = clubNight({ names: ['Kari & Ola', 'Per & Pål', 'Mia', 'Lise'], fast: false, settings: { gameMinutes: 15, warmup: false } });
    await lab.flush();
    const [first] = await sessionsOf(store);
    const replay = replaySession(first.header, first.entries);
    expect(replay.check.firstDifference).toBeUndefined();
    expect(replay.check.rounds).toBe(game.history.length);
    expect(replay.game.totals).toEqual(game.totals);
  });

  it('never stores a name: not in commands, voice lines, results, the CSV or best keys', async () => {
    const { lab, store } = clubNight({ names: ['Kari & Ola', 'Øystein', 'Mia'], settings: { myName: 'Martyn' } });
    await lab.flush();
    for (const m of await store.list()) {
      const text = sessionText(m.header, await store.chunks(m.id)).toLowerCase();
      for (const n of ['kari', 'ola', 'øystein', 'mia', 'martyn']) expect(text).not.toMatch(new RegExp(`(?<![\\p{L}])${n}(?![\\p{L}])`, 'u'));
      if (m.gameStarted) expect(text).toContain('rower 1a');
    }
  });

  it('starts a fresh session for the next game, and closes one left open by a closed tab', async () => {
    const { lab, store, run, game } = clubNight({ names: ['Kari', 'Ola'] });
    run(5000); // a few seconds in the lobby, then the tab closes
    await lab.flush();
    const all = await sessionsOf(store);
    expect(all).toHaveLength(2);
    expect(all[1].meta.status).toBe('recording');
    expect(all[1].header.start.phase).toBe('lobby');
    // Next start: the open one was left by a closed tab, so it is closed as "app closed".
    const lab2 = new ErgLab({ store, flushMs: 0, wallClock: () => new Date(START + 60_000).toISOString() });
    lab2.attach(new GameMachine({ rng: lab2.rng, settings: { erglab: false } }), null);
    await lab2.uploadPending();
    const after = await store.list();
    expect(after.find((m) => m.id === all[1].meta.id)!.endReason).toBe('app closed');
    expect(game.phase).toBe('lobby');
  });

  it('switching ErgLab off throws the current session away and records nothing more', async () => {
    const { lab, store, game, run } = clubNight({ names: ['Kari'] });
    await lab.flush();
    const before = (await store.list()).length; // the finished game + the new lobby session
    expect(before).toBe(2);
    game.updateSettings({ erglab: false });
    run(3000);
    await lab.flush();
    expect(await store.list()).toHaveLength(1);
    expect(lab.recording).toBe(false);
    game.updateSettings({ erglab: true });
    expect(lab.recording).toBe(true);
  });

  it('leaves heart rate out unless the host switches it on', async () => {
    let now = 0;
    const store = new MemoryStore();
    const lab = new ErgLab({ store, clock: () => now, flushMs: 0 });
    const game = new GameMachine({ rng: lab.rng });
    const ergs = new ErgManager(game);
    lab.attach(game, ergs);
    // As the adapter sends it: bytes separated by spaces (dataViewToHex). Byte 6 (0x96 = 150) is the heart rate.
    const packet = '00 01 02 03 04 05 96 07 08 09 10 11 12 13 14 15';
    ergs.onRaw!(1, { c: '0032', hex: packet, t: 1 });
    game.sample({ slot: 1, t: 1, elapsedS: 1, distanceM: 1, strokeRate: 20, heartRate: 150 });
    game.updateSettings({ erglabHeartRate: true });
    now = 10;
    ergs.onRaw!(1, { c: '0032', hex: packet, t: 2 });
    game.sample({ slot: 1, t: 2, elapsedS: 1, distanceM: 1, strokeRate: 20, heartRate: 151 });
    await lab.flush();
    const [s] = await sessionsOf(store);
    const raws = s.entries.filter((e) => e[1] === 'raw').map((e) => (e[2] as { h: string }).h);
    expect(raws).toEqual(['000102030405ff070809101112131415', '00010203040596070809101112131415']);
    const samples = s.entries.filter((e) => e[1] === 'sample').map((e) => (e[2] as { heartRate?: number }).heartRate);
    expect(samples).toEqual([undefined, 151]);
  });

  it('uploads finished sessions, and keeps them for later when there is no server', async () => {
    const sent: string[] = [];
    let answer: 'ok' | 'no-server' = 'no-server';
    const uploader: Uploader = async (meta, bytes) => {
      if (answer === 'ok') {
        const { header } = await readSessionFile(bytes);
        sent.push(header.id);
        expect(header.id).toBe(meta.id);
      }
      return answer;
    };
    const { lab, store } = clubNight({ names: ['Kari'], uploader });
    await lab.uploadPending();
    expect(sent).toEqual([]);
    expect(lab.summary.waiting).toBe(1);
    answer = 'ok';
    await lab.uploadPending();
    expect(sent).toHaveLength(1);
    expect((await store.list()).filter((m) => m.uploaded)).toHaveLength(1);
    expect(lab.summary.waiting).toBe(0);
  });

  it('a 30-minute game with 8 ergs stays a small file', async () => {
    const { lab, store } = clubNight({ names: ['A1', 'B2', 'C3', 'D4', 'E5', 'F6', 'G7', 'H8'], settings: { gameMinutes: 30 }, fast: false, again: false });
    await lab.flush();
    const [m] = await store.list();
    const text = sessionText(m.header, await store.chunks(m.id));
    const zipped = await gzip(text);
    // Bots send no raw packets: add 8 real PM5s at ~10 packets a second (about 60 bytes each as JSON).
    const rawBytes = 8 * 10 * 30 * 60 * 60;
    const minutes = Math.round(parseSession(text).entries.at(-1)![0] / 60000);
    console.log(`ErgLab size, ${minutes} min recorded, 8 ergs: ${m.entries} entries, ${(text.length / 1e6).toFixed(1)} MB as text, ` +
      `${(zipped.length / 1e6).toFixed(2)} MB compressed; with real PM5 packets about ${((text.length + rawBytes) / 1e6).toFixed(0)} MB as text`);
    expect(minutes).toBeGreaterThanOrEqual(30);
    expect(zipped.length).toBeLessThan(5e6);
  });
});

describe('ErgLab delete during upload', () => {
  it('a session deleted while its upload is on the way does not come back', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let calls = 0;
    const uploader: Uploader = async () => { calls++; await gate; return 'failed'; };
    const { lab, store } = clubNight({ names: ['Kari'], uploader });
    while (calls === 0) await new Promise((r) => setTimeout(r, 1));
    const deleting = lab.deleteAll();
    release();
    await deleting;
    await lab.uploadPending();
    const left = await store.list();
    expect(left.every((m) => m.status === 'recording')).toBe(true); // only the fresh lobby session
  });
});

describe('ErgLab names', () => {
  it('replaces whole names only, keeps lower case for best keys, and keeps pairs as pairs', () => {
    const a = new Anonymizer();
    const g = new GameMachine();
    g.setSlot(1, { names: 'Kari & Ola' });
    g.setSlot(2, { names: 'Åse' });
    a.update(g.slots);
    expect(a.text('Great rowing, Kari! Ola next. Karin stays.')).toBe('Great rowing, Rower 1a! Rower 1b next. Karin stays.');
    expect(a.text('obj:åse:hitTheRate:normal:normal')).toBe('obj:rower 2:hitTheRate:normal:normal');
    expect(a.value({ 'Kari & Ola': 3 })).toEqual({ 'Rower 1a & Rower 1b': 3 });
  });
});

describe('ErgLab: save all games (19 Dec 2026)', () => {
  it('packs every game on the laptop into one .tar that a normal tar tool can read', async () => {
    const store = new MemoryStore();
    clubNight({ names: ['A', 'B'], store });
    const { lab } = clubNight({ names: ['A', 'B'], store });
    const f = await lab.allGamesFile();
    expect(f).not.toBeNull();
    expect(f!.count).toBeGreaterThanOrEqual(2);
    expect(f!.name).toMatch(/^erglab-all-games-\d{4}-\d{2}-\d{2}\.tar$/);
    // Read the tar back: 512-byte headers, each followed by an .erglab file that opens.
    const dec = new TextDecoder();
    let o = 0;
    let found = 0;
    while (o + 512 <= f!.bytes.length) {
      const h = f!.bytes.subarray(o, o + 512);
      if (h.every((b) => b === 0)) break;
      const name = dec.decode(h.subarray(0, 100)).replace(/\0.*$/s, '');
      const size = parseInt(dec.decode(h.subarray(124, 136)).replace(/\0.*$/s, ''), 8);
      let sum = 0;
      h.forEach((b, i) => (sum += i >= 148 && i < 156 ? 32 : b));
      expect(parseInt(dec.decode(h.subarray(148, 154)), 8)).toBe(sum);
      expect(name).toMatch(/\.erglab$/);
      const { header } = await readSessionFile(f!.bytes.slice(o + 512, o + 512 + size));
      expect(header.format).toBe('erg-party-erglab');
      o += 512 + Math.ceil(size / 512) * 512;
      found++;
    }
    expect(found).toBe(f!.count);
  });
});
