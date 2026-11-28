# ORK Jule-Erg: product spec (as given by Martyn, 28 Nov 2026)

This is the original brief, saved word for word. It is the source of truth for the project.

---

You are building an MVP web app called "ORK Jule-Erg" (working title): a Kahoot-style, Christmas-themed
party game for up to 4 Concept2 rowing machines, for Oslo Roklubb's winter indoor sessions.
I am not a developer. Explain what you need from me in plain steps, keep the code simple and well
commented, and keep the app runnable at every milestone. Save this whole prompt as docs/SPEC.md first.

## 1. Context

- Club: Oslo Roklubb (ORK), Oslo. Winter indoor sessions, 8-15 mixed beginner and experienced rowers
  aged 25-55. Sessions are 1 hour; the game should fill one 20-25 minute block.
- Hardware: 4 Concept2 Model C indoor rowers, each with a PM5 monitor (Bluetooth Smart). One Windows
  laptop (Windows 10/11) on a stand in the middle of the 4 ergs, seen from 2-3 m away. No projector.
  Sound goes through a Bluetooth speaker paired to the laptop.
- People: 4 players at a time. Pairs can share one erg (one rows, one rests, they swap between rounds),
  so a "player slot" can be a team of 1 or 2 names.
- Test setup: I have ONE PM5 at home. I will be player 1 on the real erg; players 2-4 must work as
  simulated bots so I can test a full 4-player game alone.
- Browser: Chrome or Edge on Windows (Web Bluetooth). No backend server, no accounts, no internet needed
  during play (except Spotify, which is optional).
- Branding: ORK dark blue #2A4B9B and white, with the blue star as main element. Logo:
  https://oslo-roklubb.no/wp-content/uploads/2021/09/logoS.jpg (download into /public). Christmas
  accents: red #C8102E, gold #E8B923, pine green #1F6F4A, snow white.
- Language: UI text in English, with every string in one file (src/i18n/en.ts) so a Norwegian
  version (nb) can be added later.

## 2. The experience (target: feels like Kahoot, on ergs)

Kahoot is the reference for flow, pacing, energy and screen design. Do NOT copy Kahoot's name, logo,
music, sounds, shapes or exact colours. Make our own.

The flow:
1. Title screen: big logo, snow falling, "Press SPACE to start", festive loop.
2. Lobby: 4 big player tiles placed like the ergs around the laptop (layout configurable: 2x2 grid,
   or 4 in a row). Each tile: slot number, colour, Christmas avatar (reindeer, snowman, elf, gingerbread,
   penguin, Santa, star, tree), name(s), connection status. "Connect erg" button per tile.
   A player JOINS by taking 3 strokes ("Row to join!"), the tile pops and plays a sound.
   Each tile has a "Bot" toggle so empty slots can be filled by simulated rowers.
3. Game settings (one screen, sensible defaults): game length (Quick 10 min / Session 20 min / Long 30 min),
   which round types are in the playlist, difficulty (tolerance bands), voice on/off, music on/off.
4. Round intro card (5 s): round name, one-line rule, icon. Voice reads it out.
5. 3-2-1 countdown with big numbers and beeps.
6. Live round screen: the CALL in huge type at the top ("RATE 22!"), a shrinking time bar, and 4 player
   lanes showing current rate / split / power as big numbers plus a coloured status (green = on target,
   amber = close, grey = off). On-target players get a glow and a little sparkle.
7. Round result (6-8 s): who hit it, reaction times, points gained ("+850"), animated bars.
8. Leaderboard after every round: animated reordering, "on a streak of 3!" badges.
9. Every 3-4 rounds a "Sleigh break" (30-60 s easy rowing / pair swap): "SWAP!" voice call for pairs.
10. Final podium: 3-2-1 reveal with drumroll, confetti, fun titles for everybody (see 5.4), and a
    "Save results" button (CSV download). Then "Play again".

Design rules:
- Readable from 3 m on a 14-15 inch laptop: call text at least 15% of screen height, numbers huge, max 3
  pieces of info per lane. Full screen (F11 / Fullscreen API). 16:9, 1920x1080 and 1366x768 both fine.
- Lots of motion and sound but never blocking: transitions under 400 ms.
- Keyboard control for the coach (no mouse needed during play): SPACE = next/start, P = pause,
  S = skip round, M = music on/off, V = voice on/off, 1-4 = toggle bot on slot, ESC = back to lobby.

## 3. Scoring philosophy (important)

The game must reward FOLLOWING CALLS, not power or distance, so a beginner can beat a strong rower.
- Score precision (how close to the target) and reaction time (how fast you get there), and holding it.
- Never score raw watts, raw distance or raw speed against other players.
- Where power or split is used, compare each player to their OWN baseline (measured in warm-up).
- Kahoot-like: max ~1000 points per round, streak bonus (+100 per consecutive "hit", max +300),
  everybody who tries gets something (minimum 50 points for participation).
- All scoring lives in pure functions in src/game/scoring.ts with unit tests.

## 4. Round types for the MVP

Each round type is a module implementing one interface (see 6.3), so new ones are easy to add.
Durations are defaults; put them in a config file.

1. **Hit the Rate** (45 s). Voice: "Rate twenty-two... GO!". Target random from 18-28 (even numbers).
   Points: reaction (time until the first stroke within ±1 spm, up to 500 pts, falling linearly to 0 at
   15 s) + hold (share of strokes within ±1 spm for the rest of the round, up to 500 pts).
2. **Rate Ladder** (60-80 s). Steps 20 → 22 → 24 → 26 (or random order, "surprise ladder"), 15-20 s each,
   voice calls each change. Score each step like Hit the Rate, scaled.
3. **Split Sniper** (60 s). Each player has a personal target split = their warm-up average split
   (see 4.0). Voice: "Lock onto your split!". Points for each stroke within ±1.0 s/500 m of the personal
   target; bonus for 5 in a row ("sniper streak"). Lane shows target vs actual.
4. **Freeze!** (short, 20-30 s, played 2-3 times inside one round). Players row at a called rate, then at a
   random moment the voice shouts "EASY!" (or "FREEZE!"). First player whose stroke power drops below
   30 W (or below 35% of their own baseline, whichever is higher) or who stops stroking wins most points.
   Rank by reaction time: 1st 1000, 2nd 800, 3rd 600, 4th 400. Early cheaters (easy before the call) lose
   points: show a funny "Too early, elf!" message.
5. **Ghost Rhythm** (60 s). An animated ghost rower (a ghost reindeer) rows on screen at a rate that
   changes without warning every 10-15 s (18-26). Players match the ghost's rate. The display shows the
   ghost's strokes as a pulsing light so players can follow the rhythm, not a number. Points = share of
   strokes within ±1 spm of the ghost's current rate, with a 3 s grace period after each change.
6. **Chunk Club** (90 s): 10 strokes STRONG, 10 strokes TECHNIQUE, 10 strokes STEADY, called by voice,
   based on each player's own stroke count.
   - Strong: stroke power ≥ 115% of own baseline power. Points per qualifying stroke.
   - Technique: rate 18-20 with a slow recovery (recovery time ≥ 2x drive time).
   - Steady: consistency (lowest variation in split over the 10 strokes, compared to own baseline).
   Who finishes the 30 strokes correctly first gets a +200 bonus.

4.0 **Warm-up calibration** (2 min, at the start of every game, not scored): "Sleigh warm-up: row
   comfortably at rate 20". Store each slot's median split and median stroke power as their baseline.
   For bots, generate a baseline. Allow skipping calibration in dev mode with default baselines.

A game is a playlist of rounds, e.g. Session 20 min: warm-up, Hit the Rate, Freeze!, Split Sniper,
Sleigh break, Rate Ladder, Ghost Rhythm, Freeze!, Sleigh break, Chunk Club, Final podium.

## 5. Sound, voice, theme

5.1 Sound effects: generate with the Web Audio API (no copyrighted audio). Needed: lobby join "pop",
   countdown beeps, GO horn, sleigh bells on hit, "whoosh" leaderboard, drumroll, fanfare, cheer. A short
   synthesized jingle-bell loop for the lobby is fine. All volumes in one mixer (src/audio/mixer.ts).
5.2 Voice calls: Web Speech API (speechSynthesis). Pick an English voice by default with a setting for
   any installed voice (Norwegian nb-NO if present). Calls must be short and punchy. Queue calls so
   they never overlap, and duck music/sfx while the voice speaks.
5.3 Theme: snow particle layer (canvas, light on CPU), ORK star as the "Christmas tree star" on the
   title and podium, slot colours that work on a dark blue background.
5.4 Fun podium titles (each player gets one): "Rudolph Rate-Master" (best rate rounds),
   "Split Sniper Elf" (best Split Sniper), "Snowball Starter" (fastest average reaction),
   "Ice Statue" (best Freeze!), "Ghost Whisperer" (best Ghost Rhythm), "Steady Sleigh" (most consistent),
   "Chunk Champion", "Comeback Kid" (biggest rank jump), "Jingle Jitter" (most enthusiastic: most strokes).
   Never mock anyone; every title is positive.

## 6. Architecture

6.1 Stack: Vite + TypeScript + React (or Preact). No backend. Vitest for tests. Keep dependencies few.
   Runs on http://localhost:5173 during development (Web Bluetooth works on localhost). Add an option to
   build a static site (npm run build) and later host it on GitHub Pages (HTTPS), but that is not needed
   for the MVP.

6.2 Erg layer: one interface, three implementations.

```ts
interface ErgSample {           // normalised, emitted on every update
  slot: 1 | 2 | 3 | 4;
  t: number;                    // performance.now() ms when received
  elapsedS: number;             // PM5 elapsed time (s)
  distanceM: number;
  strokeRate: number;           // spm as reported by PM5
  instRate?: number;            // our own rate: 60 / (driveTime + recoveryTime) of the last stroke
  paceS500?: number;            // current split, s per 500 m
  strokePowerW?: number;
  strokeCount?: number;
  strokeState?: number;         // 0-4, see PM5 spec
  heartRate?: number;
}
interface StrokeEvent { slot; t; strokeCount; driveTimeS; recoveryTimeS; powerW; paceS500; instRate }

interface ErgAdapter {
  connect(): Promise<void>;     // must be called from a user click (Web Bluetooth rule)
  disconnect(): void;
  onSample(cb: (s: ErgSample) => void): void;
  onStroke(cb: (e: StrokeEvent) => void): void;   // fires once per stroke
  status: 'disconnected' | 'connecting' | 'connected' | 'lost';
  label: string;                // e.g. "PM5 430123456"
}
```
   - Pm5BleAdapter (Web Bluetooth, the real thing, see section 7).
   - SimulatedErgAdapter (bots and manual control, see section 8).
   - (Optional, later) Pm5HidAdapter over USB with WebHID and CSAFE. The PM5 enumerates as a USB HID device
     (manufacturer string "Concept2", report IDs 1/2/4 of 20/120/62-or-500 bytes, see Table 13 of the PDF).
     Concept2's USB vendor id is believed to be 0x17A4 (not in the PDF); verify. Only build this if Bluetooth with 4 ergs turns out unreliable.
   Game logic must ONLY see ErgSample / StrokeEvent, never Bluetooth bytes.

6.3 Round interface:
```ts
interface RoundType {
  id: string; name: string; rule: string; durationS: number;
  start(ctx: RoundContext): void;            // ctx has players, baselines, voice, sfx, clock
  onStroke(e: StrokeEvent): void;
  onTick(nowMs: number): void;               // ~10 Hz
  liveView(slot): LaneView;                  // what each lane shows right now
  result(): RoundResult;                     // points + stats per slot
}
```
6.4 State: a single game state machine (title → lobby → settings → calibrate → intro → countdown →
   live → result → leaderboard → ... → podium). Pure TypeScript, unit tested, UI just renders it.
6.5 Persistence: localStorage for player names, avatars, settings and last results. CSV export of
   results per game (date, slot, names, round, points, reaction, hit %). Nothing else.
6.6 Debug overlay (press D): per-slot raw values, packets per second, last packet age, battery-free.

## 7. PM5 Bluetooth details

Source: Concept2 "PM CSAFE Communication Definition" (rev 0.31/0.34, 17 Jul 2025), section "Smart Bluetooth",
Table 14 (characteristics) and Table 15 (multiplexed):
https://cms.concept2.com/sites/default/files/2026-03/Concept2%20PM%20CSAFE%20Communication%20Definition.pdf
The values below were checked against it. Read Table 14 yourself before writing the parser (if you cannot
download it, ask me to save it into docs/) and tell me if anything differs. Write parser unit tests from
byte fixtures.

All PM5 UUIDs use the base CE06xxxx-43E5-11E4-916C-0800200C9A66 (128-bit; use lowercase in code).

| Purpose                        | UUID         | Notes                                  |
|--------------------------------|--------------|----------------------------------------|
| Discovery service (advertised) | CE060000-... | use in requestDevice filters           |
| Device information service     | CE060010-... | model, serial, firmware (read)         |
| Control service                | CE060020-... | CSAFE: 0x0021 write to PM, 0x0022 notify from PM (not needed for MVP) |
| Rowing service                 | CE060030-... | all rowing data below                  |
| General status                 | CE060031-... | notify                                 |
| Additional status 1            | CE060032-... | notify (rate, pace, HR)                |
| Additional status 2            | CE060033-... | notify (avg power, calories, splits)   |
| Sample rate                    | CE060034-... | read/write, 1 byte: 0 = 1 s, 1 = 500 ms (default), 2 = 250 ms, 3 = 100 ms |
| Stroke data                    | CE060035-... | notify, once per stroke                |
| Additional stroke data         | CE060036-... | notify, once per stroke (stroke power) |
| Split/interval data (+ add.)   | CE060037/38  | not needed for MVP                     |
| End of workout summary (+add.) | CE060039/3A  | not needed for MVP                     |
| Heart rate belt info           | CE06003B     | not needed                             |
| Force curve                    | CE06003D     | not needed for MVP (nice later)        |
| Multiplexed information        | CE060080-... | one characteristic carrying IDs 0x31-0x3F (one ID byte, then data). Packets are shorter than the individual characteristics (Table 15 layouts differ slightly), and an ID is only sent there while its own characteristic is NOT subscribed. Fallback only. |

Byte layouts (multi-byte values are little-endian: Lo, Mid, Hi):
- 0x0031 General status (19 bytes): 0-2 elapsed time (0.01 s), 3-5 distance (0.1 m), 6 workout type,
  7 interval type, 8 workout state, 9 rowing state (0 inactive, 1 active), 10 stroke state
  (0 waiting for min speed, 1 waiting to accelerate, 2 driving, 3 dwelling after drive, 4 recovery),
  11-13 total work distance (1 m), 14-16 workout duration, 17 workout duration type, 18 drag factor.
- 0x0032 Additional status 1 (17 bytes): 0-2 elapsed time (0.01 s), 3-4 speed (0.001 m/s), 5 stroke rate (spm),
  6 heart rate (bpm, 255 = none), 7-8 current pace (0.01 s per 500 m), 9-10 average pace (0.01 s),
  11-12 rest distance (1 m), 13-15 rest time (0.01 s), 16 erg machine type (if present).
- 0x0033 Additional status 2 (20 bytes): 0-2 elapsed time, 3 interval count, 4-5 average power (W),
  6-7 total calories, 8-9 split/interval avg pace (0.01 s), 10-11 split/interval avg power (W),
  12-13 split/interval avg calories, 14-16 last split time (0.1 s), 17-19 last split distance (1 m).
- 0x0035 Stroke data (20 bytes): 0-2 elapsed time (0.01 s), 3-5 distance (0.1 m), 6 drive length
  (0.01 m), 7 drive time (0.01 s), 8-9 recovery time (0.01 s), 10-11 stroke distance (0.01 m),
  12-13 peak drive force (0.1 lbf), 14-15 average drive force (0.1 lbf), 16-17 work per stroke (0.1 J),
  18-19 stroke count.
- 0x0036 Additional stroke data (18 bytes): 0-2 elapsed time (0.01 s), 3-4 stroke power (W), 5-6 stroke
  calories (cal/hr), 7-8 stroke count, 9-11 projected work time (1 s), 12-14 projected work distance (1 m),
  15-17 projected work other.

Parser rules: check DataView byteLength before reading; ignore unknown trailing bytes (newer firmware
may add fields); treat pace 0 / power 0 as "not rowing".

Connection flow:
- navigator.bluetooth.requestDevice({ filters: [{ namePrefix: 'PM5' }, { services: [DISCOVERY] }],
  optionalServices: [DEVICE_INFO, CONTROL, ROWING] }). One click per slot (browser requires a user
  gesture for each device chooser).
- Write 1 (500 ms) or 2 (250 ms) to the sample-rate characteristic. Start with 500 ms for 4 ergs, make
  it a setting.
- Subscribe to 0x0031, 0x0032, 0x0035, 0x0036. Build StrokeEvent when 0x0035 and 0x0036 with the same
  stroke count have both arrived (or after 300 ms with what you have).
- Reaction timing: use instRate from drive+recovery time of the latest stroke (reacts within one stroke)
  rather than the PM5's averaged stroke rate, which lags 2-3 strokes. Show the PM5 rate on screen if it
  is steadier, but score on instRate. Make this choice a config flag and log both in debug overlay.
- Handle 'gattserverdisconnected': mark tile "lost", pause scoring for that slot, offer one-click
  reconnect (device.gatt.connect() on the stored BluetoothDevice). Never crash the game.
- The PM5 accepts only one Bluetooth app at a time: if it is connected to ErgData or a phone, it will
  not show up. Show this hint in the chooser help text.
- The rower just uses "Just Row" on the PM5; the game does not program workouts in the MVP. Note that
  elapsed time and distance reset when the PM5 goes idle; the game must use its own clock and deltas.
- Windows usually handles 4-7 BLE connections. Test 4 early (with bots now, real ergs at the club). If
  the laptop's adapter struggles, a cheap USB Bluetooth 5.x dongle is the fix; document this.

## 8. Simulator / mock-erg mode (must exist from milestone 1)

- SimulatedErgAdapter produces realistic StrokeEvents: drive ~0.8-1.0 s, recovery fills the rest of
  the stroke cycle, power ~ k / pace^3, small random noise.
- Bot personalities: "Beginner" (slow reactions 2-5 s, drifts ±2 spm, sometimes misses calls),
  "Steady" (accurate, 1-3 s reactions), "Show-off" (overshoots targets, high power). Bots react to the
  current round's target through a small "intent" API the round exposes (target rate / easy now).
- Manual mode for one slot: keyboard or on-screen sliders for rate (16-36) and power, plus an
  "EASY" key, so I can test without rowing.
- URL switches: ?sim=all (4 bots), ?sim=2,3,4 (bots on 2-4, slot 1 is for a real PM5), ?fast=1
  (rounds 3x shorter for testing), ?debug=1.
- "Record & replay": optionally record real PM5 packets to a JSON file and replay them through the
  parser in tests. Record a sample from my erg in milestone 2.

## 9. Music (Spotify) and fallback

Goal: the ORK winter playlist plays during the game, quieter during voice calls and round intros,
louder in breaks and on the podium.

Facts to respect (checked Nov 2026; re-check https://developer.spotify.com/documentation/web-api
before building, and tell me if anything changed):
- Since the February 2026 changes, a Spotify app in Development Mode needs the app OWNER to have Spotify
  Premium, allows only 5 users per app, and Extended Quota is only for large registered businesses.
  For us that is fine: only the club laptop's Spotify account (Premium) logs in.
- The player endpoints still work in Development Mode: get devices, transfer playback, start/resume
  with a playlist context, pause, next, set volume, current playback state.
- The Web Playback SDK (browser becomes a Spotify player) needs Premium too. Check if it still works for
  Development Mode apps; do not rely on it until tested.
- Auth must be Authorization Code with PKCE (no client secret in a browser app). Spotify no longer
  accepts "localhost" as redirect; use http://127.0.0.1:5173/callback and open the app on 127.0.0.1.
- Follow Spotify's Developer Policy and keep the Spotify name and logo use within their rules.

Build it in three levels, so music never blocks the game:
- Level 0 (always works, build first): no integration. Music toggle in settings says "Play the ORK
  playlist in the Spotify app at ~50% volume". Game sounds and voice are mixed loud enough on top.
  Our own sfx/voice can still be louder or softer per setting.
- Level 1 (recommended MVP): Spotify Connect remote control via the Web API. The Spotify desktop app on
  the laptop is the player; our app logs in once (PKCE, token refresh), picks the device, starts the
  playlist (setting: playlist URL), and ducks by setting volume (e.g. 60% normal, 25% during calls,
  80% on podium). Rate-limit volume calls (max 1 per second) and handle "device not found" by telling
  the coach to press play once in Spotify. If volume control is not allowed on the device, fall back
  to pause/resume at key moments.
- Level 2 (optional, only if Level 1 works and the SDK is allowed): Web Playback SDK so music plays
  inside our page and ducking is local and instant.

Keep all Spotify code in src/music/ behind a MusicController interface (play, pause, duck(level),
restore) with a NoMusicController for Level 0.

## 10. Milestones (stop after each one, tell me how to test it, wait for my OK)

1. Skeleton + simulator: project setup, theme, title, lobby with 4 bot tiles, one round type
   (Hit the Rate) end to end with scoring, leaderboard and podium, sfx + voice. Runs with ?sim=all.
2. Real PM5 on slot 1: Pm5BleAdapter, parser + tests, debug overlay, reconnect. Test with my erg at
   home with bots on 2-4. Record a packet sample for tests.
3. All 6 round types + warm-up calibration + game presets + Sleigh breaks + pairs/SWAP calls.
4. Polish: animations, snow, podium titles, CSV export, keyboard shortcuts, settings saved.
5. Music: Level 0, then Level 1 Spotify Connect.
6. Club test checklist for 4 ergs (printable one-page coach guide in docs/COACH.md: setup, connect,
   play, troubleshooting).

## 11. MVP acceptance criteria

- With ?sim=all, a full 20-minute game runs with no errors, all screens readable from 3 m.
- My PM5 connects in under 30 s from clicking "Connect erg", shows live rate/split/power, and survives
  a disconnect + reconnect mid-game.
- Hit the Rate on my PM5: reaction time is measured within one stroke of reaching the target.
- A "Beginner" bot that follows calls well can beat a "Show-off" bot that ignores them.
- Voice calls and sfx play through the laptop's default output (the Bluetooth speaker). Note that
  Bluetooth speakers add 100-300 ms delay; add an audio-latency setting and start the GO sound early.
- Everything works offline except Spotify.
- README.md explains in plain words how to start the game.

## 12. Ways of working

- Plain, simple code. Small files. Comments for the tricky parts (Bluetooth, scoring).
- Unit tests for parsers, scoring and the state machine. Run them before saying a milestone is done.
- Use git: commit after each working step with a clear message.
- When you need me to do something (click, plug in, install), give numbered steps for Windows.
- Ask me before adding heavy libraries, a backend, or anything that costs money.
