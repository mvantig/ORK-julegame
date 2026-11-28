# ORK Jule-Erg

A Christmas party game for up to 4 Concept2 rowing machines, made for Oslo Roklubb's winter indoor sessions.
The coach's laptop shows the calls ("RATE 22!") and everyone's numbers; players score points for
following the calls quickly and accurately, not for being the strongest.

The full plan is in [docs/SPEC.md](docs/SPEC.md).

## Status: milestone 1 (skeleton + simulator)

Working now:
- Title screen, lobby ("row 3 strokes to join"), settings, round intro, 3-2-1 countdown,
  live round, round result, leaderboard and podium with confetti and fun titles.
- One round type: **Hit the Rate**.
- Bots (Beginner, Steady, Show-off) and a Manual rower you control with keys or sliders.
- Sound effects (all made by the computer, no audio files) and voice calls.
- Save results as a CSV file on the podium.

Coming next: real PM5 over Bluetooth (milestone 2), the other five round types, warm-up and
Sleigh breaks (3), polish (4), Spotify (5) and a coach guide (6).

## How to start the game (Windows)

You only need to do steps 1 and 2 once.

1. Install **Node.js**: go to https://nodejs.org, download the **LTS** version, run the installer
   and click Next until it is done (the default options are fine).
2. Unzip the game folder somewhere easy, for example `Documents\ork-jule-erg`.
3. Double-click **`start-game.bat`** in that folder.
   - The first time it downloads the parts it needs (about a minute).
   - Then your browser opens the game with 4 bots. Use **Chrome or Edge**.
   - Keep the black window open while you play. Close it to stop the game.

If the browser does not open by itself, open Chrome or Edge and go to
http://127.0.0.1:5173/?sim=all

## Playing

- **SPACE** moves on: title → lobby → settings → game.
- In the lobby each tile is one erg. Pick **Bot** (Beginner / Steady / Show-off), **Manual** or **Off**.
  A player joins by rowing 3 strokes. Click the avatar to change it, click the name to type one
  (pairs: "Kari & Ola").
- Press **F** for full screen.

Coach keys during play:

| Key | What it does |
|-----|--------------|
| SPACE | next / start |
| P | pause / continue |
| S | skip (ends the round or screen now) |
| M | music (lobby jingle) on/off |
| V | voice on/off |
| 1-4 | bot on/off for that erg (lobby only) |
| D | debug numbers |
| F | full screen |
| ESC | back to the lobby |

Manual rower keys (when one tile is set to Manual): **↑ ↓** rate, **← →** power, hold **E** for
"easy", **R** to stop/start rowing. There are sliders in the bottom-right corner too.

## Address-bar switches

Add these after the address, for example `http://127.0.0.1:5173/?sim=all&fast=1`:

- `?sim=all`: all 4 ergs are bots.
- `?sim=2,3,4`: bots on ergs 2-4, erg 1 left free for you (the real PM5 in milestone 2).
- `fast=1`: rounds are 3 times shorter, for quick testing.
- `debug=1`: show the debug numbers from the start.

## For developers

```
npm install
npm run dev      # http://127.0.0.1:5173
npm test         # unit tests (scoring, state machine, full simulated games)
npm run build    # static site in dist/
```

Code map:
- `src/game/` the game: state machine (`machine.ts`), scoring rules (`scoring.ts`), round types (`rounds/`).
- `src/erg/` rowing machines: shared types, simulator/bots, and (milestone 2) the PM5 Bluetooth adapter.
- `src/audio/` sound effects, voice calls and the volume mixer.
- `src/ui/` screens and styling. `src/i18n/en.ts` holds every piece of text.
- `src/config.ts` timings, tolerances and other numbers you may want to tweak.

The ORK logo goes in `public/ork-logo.jpg` (shown on the title screen if present; the star is drawn by the app).
