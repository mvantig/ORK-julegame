# ErgLab for Erg Party: full approach, ready to port

**What this is.** A handover for adding ErgLab, the usage recorder, to **Erg Party**, the generalized
year-round version of the game. It stands on its own: you don't need to open the Christmas repository
to follow it. ErgLab was first built for the ORK Jule-Erg game in December 2026 (ORK-julegame PR #43).
This document gives the approach, the decisions, the data contract, the code shapes and a step-by-step port.

Written 16 Dec 2026. Owner: Martyn. Plan with reasoning: https://claude.ai/artifact/EaCxMcJJuDj3h784oAXG4t

---

## 1. Purpose in one paragraph

ErgLab works like a flight recorder. It records everything that goes into the game: raw erg data at the finest
level, every key press and click, every command, the game clock and the game's dice. It also records everything
that comes out: screens, voice lines, sounds, what each lane showed, scores, results and connection health.
The aim is to learn from real sessions how to improve the user experience. Because the game engine is
deterministic, the recorded inputs are enough to replay any session exactly. The recorded outputs answer
most questions without a replay, and they prove that a replay is true.

## 2. Decisions already made (Martyn, 16 Dec 2026)

| Decision | Choice |
| --- | --- |
| Recording on by default? | On, with a visible REC dot and a lobby notice; one tap turns it off and deletes the current recording |
| Names in the file? | Never: each person becomes `Rower <erg>` (pair: `Rower 3a & Rower 3b`) |
| Heart rate? | Left out unless the host switches it on (health data under GDPR) |
| Where files go | On the laptop first (browser storage), plus automatic upload from the hosted site to a Cloudflare R2 bucket |
| Retention on the laptop | 60 days, plus a "Delete all ErgLab data" button |

**New for the public Erg Party (decide before launch).** In the Christmas version, only Martyn's own club
uploads. Once other clubs use the public app, their sessions would land in Martyn's bucket, which makes him the
data controller for them. The recommended approach:
- Keep **local recording on by default**. It never leaves the laptop.
- Make **upload opt-in per club**: a club code or a "Share sessions to help improve Erg Party" switch,
  off by default.
- Add a short privacy notice (an About or Privacy page): what is recorded, no names, heart rate off,
  how long it is kept, and how to ask for deletion.
- Tag each upload with a random club id, never a club name, unless the club agrees.

## 3. What the engine must provide (the contract)

ErgLab works because of how the game engine is built. Erg Party inherits this design. Check each point,
because the whole replay depends on them.

1. **One pure game object** (`GameMachine`). It never reads the clock or randomness by itself:
   - time arrives only through `tick(nowMs)` (10 times a second from the UI loop);
   - erg data arrives only through `sample(ErgSample)` and `stroke(StrokeEvent)`;
   - user intent arrives only through public commands (`press(key)`, `setSlot`, `updateSettings`, `startGame`,
     `addErg`, `removeErg`, `preparePlan`, `reshufflePlan`, `setOnline`);
   - side effects leave only through an effect queue that the UI drains (`drainEffects()`: sfx, voice, music).
2. **Injected randomness.** The constructor takes `rng: () => number`. Every random choice (event order,
   targets, groups, micro-game order) uses `this.rng`, never `Math.random`. ErgLab passes in a wrapper it can
   re-seed: `const lab = new ErgLab(); new GameMachine({ rng: lab.rng })`.
3. **No direct field writes from the UI.** The UI must not write to game fields. Replace every write with a
   command: for example, the settings dice button used `game.preparedPlan = null`, and that became
   `game.reshufflePlan()`.
4. **Hidden inputs become recorded inputs.** Anything the engine asks the outside world is an input. In
   Jule-Erg the only one was `voiceBusy()` ("is the voice still talking?"), which holds the intro card.
   ErgLab records each answer. Erg Party may add more, such as a crash-resume checkpoint or a stale-PM5
   check: record those too.
5. **Bots have their own dice.** Simulated ergs (bots) get a separate random generator. Their *output*
   (samples and strokes) is recorded, so their randomness never needs replaying.
6. **Raw packet tap.** The erg manager exposes `onRaw(slot, {c, hex, t})` for every Bluetooth notification.

If Erg Party adds a new command or a new hidden input, add it to ErgLab's command list (section 6.2).
Otherwise the replay self-check will catch it: it reports the first round that differs.

## 4. What is recorded

Each session file is gzip-compressed text. The first line is a **header** (JSON). Every following line is
one entry: `[ms since session start, type, data]`.

### Header
`format` ("erg-party-erglab"), `version`, `id` (UUID), `startedAt` (ISO), `t0` (performance.now at start),
`seed`, `app {version: "x.y.z+commit", built}`, `device {screenW, screenH, dpr, userAgent, host}`, `heartRate`,
`fast`, and `start`: the game state when recording began (`phase`, `phaseStartMs`, `settings`,
`slots` with names replaced, `online`, `preparedPlan`, and the personal bests and remembered warm-ups
of the people on the ergs only).

### Entries
| Kind | Type | Data |
| --- | --- | --- |
| Input | `raw` | `{s: erg, c: characteristic e.g. "0035", h: hex without spaces}`, every PM5 packet (about 10 a second per erg) |
| Input | `sample` | the `ErgSample` given to the game (heart rate removed unless on) |
| Input | `stroke` | the `StrokeEvent` given to the game |
| Input | `k` | a clock tick: the exact `nowMs` passed to `tick()` |
| Input | `call` | `{m: method, a: args}` for each command from outside the game (names replaced) |
| Input | `vb` | each answer to `voiceBusy()` |
| Input | `state` | `{bests, knownBaselines}` of the current players, written before key presses in title, lobby and settings when it changed |
| Input | `key` | `{d: down/up, k: key ("char" when typing in a text box), r: repeat, el: target, p: phase}` |
| Input | `ptr` | `{x, y (0-1 of the window), b: button, pt: mouse/touch, el: {tag, cls, text}, p: phase}` |
| Output | `fx` | the effects drained this tick (voice text with names replaced) |
| Output | `phase` | `{phase, paused, idx, round, item}` on every change |
| Output | `lanes` | once a second while live: `{round, totals, lanes: {slot: LaneView}, inSync}` |
| Output | `round` | each finished round record |
| Output | `final` | at the podium: totals, titles, team cup, night bests, the results CSV |
| Output | `conn` | PM5 status changes `{s, status, ms: connect time, label}` |
| Output | `health` | once a second: packets per second per erg, slowest tick gap, buffered and dropped entries |
| Output | `err`, `env`, `end` | page errors; tab hidden or visible, online or offline, session start reason; end reason |

**Sizes measured:** a 30-minute game with 8 bot ergs produced 55,000 entries, about 10 MB as text and
1.1 MB compressed. Real PM5s add about 8 ergs × 10 packets/s × 60 bytes, which is roughly 9 MB of text
per 30 minutes before compression.

### Reading a file (Python)
```python
import gzip, json
with gzip.open('erglab-2026-12-16-18-00-abc123.erglab', 'rt') as f:
    header = json.loads(next(f))
    entries = [json.loads(line) for line in f]
```

## 5. Privacy rules (built in, not optional)

- **Names.** An anonymizer maps every name on the ergs to `Rower <slot>` (pair members `Rower <slot>a/b`),
  matching whole words without regard to case. Lower-case input gets lower-case output, so personal-best keys
  such as `obj:kari:...` stay valid as `obj:rower 1:...`. It applies to every string *and object key* in every
  entry. Name-box commands (`setSlot({names})`) are logged as the label only, because each keystroke is a new,
  partial name. Typed characters in text boxes are logged as `char`.
- **Other people's data.** From bests and remembered warm-ups, only entries whose key contained a current
  player's name are kept.
- **Heart rate.** It is removed from samples. In raw packet `0x0032`, byte 6 (heart rate) is set to `ff`.
  The adapter's hex has spaces between bytes, so strip them before indexing; ErgLab stores hex without spaces.
  (This bug was found in review: test with the real adapter format.)
- **Off means gone.** Turning recording off deletes the current session at once. "Delete all" wipes the store.
  Make sure an upload that is in flight cannot write a deleted session back (use an epoch counter, see 6.4).
- **Retention.** Sessions older than 60 days are deleted at app start.

## 6. Implementation

Seven small modules, about 1,000 lines with the Worker route. If the Erg Party repository was made from
ORK-julegame `main` (planned from commit 18577a5), copy these files from PR #43 as they are and adjust
the names: `src/erglab/{types,anon,store,file,recorder,replay,upload}.ts`, `src/ui/components/RecDot.tsx`,
the `erglab` strings in `src/i18n/en.ts`, the Settings, Podium and App wiring, `worker/index.js` (upload route),
`wrangler.jsonc` (R2 binding), `tests/erglab.test.ts`, `tests/erglabWorker.test.ts`.

### 6.1 Sessions
- A session runs from the lobby to the end of one game. The first starts when the app opens (if on). When the
  game returns to the lobby from any in-game screen, the session ends ("after podium" or "stopped
  mid-game") and a new one starts.
- **At each session start the game's dice are re-seeded** with a new random seed stored in the header. This is
  what makes a session replayable on its own, even mid-app.
- Sessions with no game that last under 30 s are dropped. Sessions left `recording` by a closed tab or a crash are
  closed as "app closed" on the next start.

### 6.2 Listening without changing the game
Wrap the game's public methods on the instance, and log a call only when it comes from outside the game
(depth 0). Internal calls, such as `press` calling `startGame`, must not be logged twice:
```ts
const wrap = (name, before) => {
  const orig = game[name].bind(game);
  game[name] = (...args) => {
    const outside = depth === 0;
    if (outside) guard(() => before(args));
    depth++;
    try { return orig(...args); } finally { depth--; if (outside) guard(() => afterCall(name, args)); }
  };
};
COMMANDS.forEach((m) => wrap(m, (a) => logCall(m, a)));   // setSlot, press, updateSettings, ...
wrap('tick',   (a) => log('k', a[0]));
wrap('sample', (a) => log('sample', stripHeartRate(a[0])));
wrap('stroke', (a) => log('stroke', a[0]));
// outputs: wrap drainEffects (log 'fx'), wrap voiceBusy (log 'vb'), ergs.onRaw (log 'raw')
```
Rules that keep files small and replays exact:
- `setOnline` is called for every erg on every tick, so log it only when the value changes.
- `preparePlan` is logged only when it will draw a new plan (the cached plan is null).
- After each outside call, compare outputs: phase/pause/round key changed → `phase`; history grew → `round`;
  podium reached → `final`; erg statuses → `conn`; once a second → `health` and, while live, `lanes`.
- Every hook runs in `guard()` (try/catch). ErgLab must never stop the game.

### 6.3 Storage
- IndexedDB database `erg-party-erglab` with stores `sessions` (key `id`, the metadata and header) and `chunks`
  (key `[id, seq]`, JSON lines). Entries collect in memory and are written as one chunk every 5 s and on
  `pagehide`. A crash loses at most 5 s.
- All storage work runs through one promise chain, so writes never overlap.
- Back-pressure: above 100k unsaved entries, `raw` entries are dropped first; above 300k, everything is dropped.
  Drops are counted and noted in the file.
- A memory store with the same interface is used for tests and private windows.

### 6.4 Upload (hosted site)
- When a session ends, and again at app start, every finished and not-yet-uploaded session is gzipped
  (`CompressionStream`) and sent with `POST /__erglab/upload?id=<uuid>&day=YYYY-MM-DD`, body = the file,
  headers `X-ErgLab-Ergs`, `-Pm5s`, `-App`, `-Podium`.
- Result handling: **201** = done (mark uploaded). **404/405 or any other 2xx** = not our server (a local copy),
  so keep the file and stop for now. **401/403/503** = uploads switched off. Other errors count as a failed try;
  a session is retried up to 20 times.
- Uploads run one at a time. "Delete all" increments an `epoch`. An upload that comes back after the epoch
  changed, or for a session that no longer exists, writes nothing.
- Worker route (Cloudflare), placed before the password gate's page handling:
  - POST only.
  - Refuses (403) when no `SITE_PASSWORD` is set, so uploads are never open to the world.
  - Requires the password cookie (401).
  - Requires the R2 binding `ERGLAB` (503 if missing).
  - Validates `id` (`^[A-Za-z0-9-]{8,64}$`) and `day`, caps the size at 50 MB, and checks the gzip magic bytes `1f 8b`.
  - Stores the file as `sessions/<day>/<id>.erglab` with the custom metadata.
- `wrangler.jsonc`: `"r2_buckets": [{ "binding": "ERGLAB", "bucket_name": "erg-party-erglab" }]`.
  **Create the bucket before the first deploy.** Otherwise the Cloudflare build fails and the old version
  stays live. The R2 free tier (checked 16 Dec 2026) covers 10 GB of storage, 1 million writes a month
  and free downloads.
- For the public app (section 2): send uploads only when the club has opted in, and add the club id as a
  header and key prefix (`sessions/<club>/<day>/<id>.erglab`).

### 6.5 Replay and self-check
```ts
function replaySession(header, entries) {
  const game = new GameMachine({ fast: header.fast, rng: seededRng(header.seed),
                                 settings: header.start.settings, initialSlots: header.start.slots });
  Object.assign(game, { phase: header.start.phase, phaseStartMs: header.start.phaseStartMs,
                        online: header.start.online, preparedPlan: header.start.preparedPlan,
                        bests: header.start.bests, knownBaselines: header.start.knownBaselines });
  const busy = entries.filter(e => e[1] === 'vb').map(e => e[2]); let i = 0;
  game.voiceBusy = () => busy[i++] ?? false;
  for (const [, type, d] of entries) {
    if (type === 'k') { game.tick(d); game.drainEffects(); }
    else if (type === 'sample') game.sample(d);
    else if (type === 'stroke') game.stroke(d);
    else if (type === 'call') game[d.m](...d.a);
    else if (type === 'state') { game.bests = d.bests; game.knownBaselines = d.knownBaselines; }
  }
  // compare each recorded 'round' (roundId + totalsAfter) with game.history[i]; report the first difference
}
```
Store absolute `performance.now()` values in the data, and `t0` in the header. Don't convert to relative
times and back: float rounding can flip a comparison.

### 6.6 What players see
- A **REC dot** fixed in the top-right corner, small and red. On the title, lobby and settings screens it is a
  button that toggles recording. During a game it only shows.
- **Lobby notice** (one line): "This game is recorded to improve Erg Party (no names). Tap REC to turn it off."
- **Settings › More options**: ErgLab on/off, heart rate off/on, "Save ErgLab file", "Delete all ErgLab data"
  (second tap to confirm), and a line such as "3 sessions on this laptop · 1 waiting to upload".
- **Podium**: "Save ErgLab file" next to "Save results".
- **Version stamp**: `vite.config.ts` defines `__APP_VERSION__` (package version + git commit, from
  `WORKERS_CI_COMMIT_SHA` on Cloudflare or `git rev-parse HEAD` locally) and `__APP_BUILT__`.

## 7. Tests that must pass in Erg Party

1. **Whole-game replay.** Run a full game the way the app does: separate dice for bots, a 100 ms tick and a
   voice that is sometimes busy. Record it, replay it, and expect zero differences and the same final totals.
   Do it for a short game and for a long one with pairs, breaks and no warm-up.
2. **Mutation check.** The replay must fail with a wrong seed, and with `voiceBusy` answered wrongly.
   This proves the check is not trivially true.
3. **No names** anywhere in a stored session: commands, voice, results, CSV and best keys. Pairs stay pairs.
4. **Heart rate** is blanked in spaced-hex `0x0032` packets and removed from samples, unless switched on.
5. **Sessions.** A new session starts for the next game. A tab closed mid-session is closed as "app closed"
   on the next start. Switching off deletes the current session.
6. **Upload.** Files are kept when there is no server and sent when there is. A session deleted during an
   upload stays deleted.
7. **Size.** 30 minutes with 8 ergs stays under 5 MB compressed (without raw packets).
8. **Worker.** Stores a file with the cookie. Refuses without the cookie, without a site password,
   without the bucket, a non-gzip body or a bad id. Leaves the game and the login page unchanged.
9. **Real browser.** Build, play a short game with bots, type a name, download the file. Check it parses,
   replays with all rounds matching, and has no name in it.

## 8. Port checklist (in order)

- [ ] Confirm the engine contract (section 3) in Erg Party; replace any `Math.random` or direct UI field writes.
- [ ] Add `erglab` and `erglabHeartRate` to Settings (defaults true and false) and `reshufflePlan()` if the dice button exists.
- [ ] Add `onRaw` to the erg manager.
- [ ] Copy or rewrite the seven ErgLab modules; set `format` to `erg-party-erglab`.
- [ ] Wire it in the app shell: create ErgLab before the game, pass `lab.rng`, call `lab.attach(game, ergs)` after saved settings load, and call `lab.attachDom(window)` in an effect.
- [ ] Add the REC dot, the lobby notice, the Settings rows and the Podium button.
- [ ] Add the version stamp.
- [ ] Decide public-app consent (section 2); if uploads are opt-in, gate the uploader on that switch.
- [ ] Create the R2 bucket, then add the binding and the Worker route.
- [ ] Port the tests (section 7); run a real-browser check.
- [ ] Update the privacy/About page and the hosting doc.

## 9. Next phases (both versions)

- **Phase 2, replay screen:** open a `.erglab` file in the app, play it back at 1x or 8x with a scrubber, and run
  the self-check. Recorded club sessions also become test fixtures, giving real PM5 data for the parser.
- **Phase 3, session report:** one offline page per session answering the design questions: seconds from GO to
  first stroke on target, share of time on target per event, score spread, drop-offs before round end, skips,
  setup time and connect failures, drops per hour, repeated or useless key presses, the effect of voice calls,
  and the time lost per swap.
- **Phase 4, many clubs:** compare sessions across clubs (only with opt-in uploads).
