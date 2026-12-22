# ErgLab: the flight recorder

ErgLab records everything that goes into Erg Party and everything that comes out, so we can study real club
nights and improve the game. Plan and reasoning: [ErgLab plan](https://claude.ai/artifact/EaCxMcJJuDj3h784oAXG4t).

## What players see

- A red **● REC** dot in the top right corner while recording. On the title, lobby and settings screens it is
  a button: one tap switches recording off (the current recording is deleted) or back on.
- One line in the lobby: "This game is recorded to improve Erg Party (no names). Tap REC to turn it off."
- Settings, More options: ErgLab on/off, heart rate on/off, **Save ErgLab file** (the current or newest session), **Save all games** (every game on this laptop in one .tar), **Delete all ErgLab data**,
  and how many sessions are on the laptop and waiting to upload.
- Podium: **Save ErgLab file** next to Save results.

Defaults (Martyn, 16 Dec 2026): recording on, names replaced, heart rate off, upload from the hosted site.

## What is recorded

| Kind | Entry | What |
| --- | --- | --- |
| Input | `raw` | Every Bluetooth packet from every real PM5: `{s: erg, c: characteristic, h: hex}` |
| Input | `sample`, `stroke` | The erg readings the game used (PM5s, bots and keyboard rowers) |
| Input | `k` | The game clock: one tick every 100 ms (`performance.now()` value) |
| Input | `call` | Each command from outside the game: `{m: method, a: arguments}` |
| Input | `vb` | Each answer to "is the voice still talking?" (it changes the intro timing) |
| Input | `state` | Personal bests and remembered warm-ups of the people on the ergs, before lobby/settings keys |
| Input | `key`, `ptr` | Every key press/release and click/tap, with the screen and the button (typed letters are kept as `char`) |
| Output | `fx` | Sounds, voice lines, music changes and transitions |
| Output | `phase` | Every screen change, pause and round change |
| Output | `lanes` | Once a second in a live round: what each lane showed, and the totals |
| Output | `round`, `final` | Each round's record; the podium with totals, titles, team cup and CSV |
| Output | `conn`, `health` | PM5 connects/drops with timings; once a second packets per second per erg and the slowest tick |
| Output | `err`, `env`, `end` | Page errors, tab hidden/visible, internet on/off, why the session ended |

**Privacy.** Names never enter the file: each person becomes `Rower <erg>` (a pair: `Rower 3a & Rower 3b`), in
commands, voice lines, results, the CSV and personal-best keys. Bests of people who are not on the ergs are left
out. Heart rate is removed from readings and blanked (`ff`) in raw packet 0x0032 unless switched on. Sessions are
deleted from the laptop after 60 days.

## Sessions and files

A session runs from the lobby to the end of one game (back in the lobby). The first one starts when the app opens.
Short sessions without a game (under 30 s) are not kept. Entries are written to the browser's database
(IndexedDB, `erg-party-erglab`) every 5 seconds, so a crash loses at most 5 seconds; a session left open by a
closed tab is closed as "app closed" on the next start.

A `.erglab` file is gzip-compressed text: the first line is the header (app version, settings, players,
random seed, screen), then one JSON array per line: `[ms since start, type, data]`.

Reading one in Python:

```python
import gzip, json
with gzip.open('erglab-2026-12-16-18-00-abc123.erglab', 'rt') as f:
    header = json.loads(next(f))
    entries = [json.loads(line) for line in f]
strokes = [d for t, kind, d in entries if kind == 'stroke']
```

## Replay and the self-check

The game's random choices come from a seed stored in the header, and every input is recorded in order, so
feeding the inputs into a fresh game (`src/erglab/replay.ts`) rebuilds the same game. `replaySession` then
compares each replayed round with the recorded one and names the first difference, if any. Tests record whole
games and check that the replay gives the same scores (`tests/erglab.test.ts`). A real browser recording
(4 bots, 6 events) replayed with all 6 rounds matching.

## Uploads (hosted site)

At the end of each session the game sends the file to `POST /__erglab/upload` on the orkjulegame Worker
(`worker/index.js`), which stores it in the R2 bucket `erg-party-erglab` as `sessions/<day>/<id>.erglab`.
Only laptops logged in with the site password can upload, so uploads need `SITE_PASSWORD` to be set. Without
internet, or on a local copy (start-game.bat), files wait in the browser and go the next time the hosted game is
opened online.

### One-time setup (Cloudflare dashboard)

1. **R2 Object Storage**, then **Create bucket**. Name: `erg-party-erglab`. Location: Automatic. Create.
   (Cloudflare may ask you to switch R2 on and add a payment card first. The free tier covers 10 GB.)
2. Make sure the `orkjulegame` Worker has its `SITE_PASSWORD` secret (see HOSTING.md, Password).
3. Then switch uploads on in `wrangler.jsonc`: remove the `//` in front of the `r2_buckets` line (binding
   `ERGLAB`). It ships switched off, because a deploy that names a missing bucket fails and leaves the old
   version running. Until then the game records on the laptop and uploads answer "off".

To get the files: R2, open `erg-party-erglab`, open `sessions/`, pick a day, download.
