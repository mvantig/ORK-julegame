# Erg Party: Jule Edition

A Christmas party game for 1 to 8 Concept2 rowing machines (one person alone, or a whole group), made for Oslo Roklubb's winter indoor sessions.
Erg Party is the game; Jule Edition is its Christmas theme, so a non-themed version can follow later.
The coach's laptop shows the calls ("RATE 22!") and everyone's numbers; players score points for
following the calls quickly and accurately, not for being the strongest.

The full plan is in [docs/SPEC.md](docs/SPEC.md).

## Winter edition

Run `npm ci` and `npm run dev`, then open [four simulated ergs](http://127.0.0.1:5173/?sim=all)
or [eight simulated ergs](http://127.0.0.1:5173/?sim=8). Wait for the bots to join before leaving the lobby.

- Under **More options**, choose **Load ORK night** to load the eight-event club playlist into the builder. Save an unfinished custom list first. **Training** keeps the selected events and shortens introductions, results and boards to three seconds each. The preview shows the revised duration.
- **P** during an event opens coach controls. Replay restarts the event with fresh calls, Void discards its points, and Finish keeps the partial score. Either early finish excludes the event and session from personal records. **S** during play immediately voids that event.
- In this browser, the last completed event is a recovery point. After an interruption, rejoin the same slot numbers, input types and player names in the lobby, then select **Resume**. Check that each real PM5 is on the correct lane. Resume begins after the saved event. It does not restore live Bluetooth connections or a partially played event. A new event result replaces the checkpoint. Finishing the game clears its checkpoint.
- A PM5 that sends no packets for over five seconds gets a warning. Pause and check the monitor before deciding whether to replay.
- The last leaderboard shows crew highlights. The podium reveals the standings, with equal scores sharing a place. **Crew picture** saves a local 1920×1080 PNG for everyone, in lane order.

The winter scoring changes affect historical comparisons. Use a separate browser profile for rehearsals.
**Before club night**, check the actual projector, speech timing and speaker delay, then record a PM5 run and exercise disconnect and recovery with the planned number of ergs.

### Automated checks

Run `npm test` and `npm run build`. To check screen layouts, install Chromium with
`npx playwright install chromium` and run `npm run test:screens`. This drives one to eight simulated lanes
at 1280×720 using the dev server, checks for clipping and saves sample images in `screen-checks/`.
The test advances the game clock and injects tied final scores, so these images are layout fixtures.

## Game features

Working now:
- **Session builder**: pick the game length in minutes (5-30, default 10) and the game fills it with
  events and ends with the podium on time. Or pick a ready-made session (Christmas Mix,
  Crew Night, Technique Toolbox, Cox Calls, Head to Head, Arcade Night), or build **My session** yourself and save it by name.
- **Events**: Hit the Rate, Rate Ladder, Split Sniper, Freeze!, Ghost Rhythm, Chunk Club,
  plus team and pairs versions (Ghost Crew, Pair Rate, Pair Ladder). Each has a scoring mode
  (solo, team, pairs, versus) and an effort label; random games alternate them.
- **New in step 2**: Pressure Ladder (light / half / full), Up Two in Two, Quiz Row (answer by
  rowing the rate next to your answer; 30 Christmas and rowing questions in `src/game/quiz.ts`),
  Blind Rate (numbers hidden), Ratio Master (slow slide), Sleigh Glide (further per stroke),
  Hold the Line (set a split, then don't fade) and Steady Sleigh (versus: steadiest split wins).
- **New in step 3**: Tug of War (two sides pull a rope by following the call, not by brute force),
  King of the Hill (the crown sits on whoever is closest to the call), Power Ten Pairs (10 strokes
  at 115% of your own power), Snowball Sleigh (the crew rolls one snowball to Santa, a bit stronger
  every block) and Pause Drill (pause at hands away, then all catch together on the beep).
- **Quick games** (1-minute events after the PM5's own games, all scored against your own warm-up,
  every point counts on the leaderboard; a big drawn playfield sits above the lanes):
  **Reindeer Derby** (sleighs race in lanes, speed = your speed vs your warm-up; beat Rudolph's pace
  sleigh), **Snowball Throw** (every stroke throws a snowball at a target; pull the called Soft / Normal /
  Big power to hit the bullseye) and **Elf Cookie Dash** (pull harder to jump your elf higher; eat the
  cookies, dodge the coal). Each lane shows the rower's own **target split** (from their warm-up; without
  one, from their first 3 strokes of the event) and each stroke's own split, worked out from that stroke's
  power so it reacts at once. Ready-made session **Arcade Night**; a random mix never plays two quick games
  in a row.
- **New in step 4: Micro Mayhem**. The cox shouts one word (LONG, SLIDE, QUICK, PUNCH, LIGHT, FULL,
  UP TWO, DOWN TWO, GLIDE, PAUSE, TWINS, SNOWBALL) and everyone has a few strokes to do it before
  the fuse burns out. Lanes flash ✓ or ✗, each one gets a bit faster, every 4th is a team one
  (presents for all if everybody passes) and the Christmas Tree boss (rate 20-22-24-26-26-24-22-20)
  comes last. All judged on your own warm-up stroke. The micro-games live in `src/game/micro.ts`.
- **Warm-up** at the start measures everyone's normal stroke (split, power, drive length, ratio).
  Split Sniper and Chunk Club compare each rower to their OWN warm-up, so beginners can win.
  It can be skipped in Game settings ("Warm-up first?"): the game then uses each person's last
  warm-up on this laptop (by name), or a standard rower for someone new.
- **Stroke rate** (More options): "Same as the PM5 screen" (default) shows and scores exactly the
  rate the PM5 shows, so the game and the monitor always agree. "Instant" uses the rate of each
  single stroke instead, which reacts 2-3 strokes sooner. Micro Mayhem always uses the instant rate,
  because its micro-games last only a few strokes.
- **Team cup** (on by default, "Team cup?" in Game settings): a big trophy beside the lanes fills
  with gold while rowers are on target, faster the more of them are on target. Full: the room
  cheers and it starts again. It gives no points; the podium shows how many cups the room filled.
- **Pairs sharing an erg** (type "Kari & Ola"): both warm up (half each), and they **SWAP** at
  every Sleigh break. The game always uses the numbers of whoever is rowing.
- **Team and pairs scoring**: you keep half your own points and get half your team's average.
- **Transitions between events**: a short animation as each event's card comes in (Santa's
  sleigh, a snow burst, a present bursting open, a candy-cane wipe, and a gold "FINAL EVENT!"),
  plus one motivating line from the standings ("Only 40 points between Kari and Ola!").
  Each transition has its own big sound, always the same one and timed to the animation: a
  whoosh with sleigh bells and a steel-drum lick as the sleigh flies past, a magic burst with a
  chiptune run for the snow, a thump, boing, wobble and balloon pop with clapping for the present, a
  swoosh and sax lick for the candy cane, and a crowd "ooh", drum roll, cymbal crash, fanfare and
  applause for the final one. They are ready-mixed files built from CC0 recordings
  (`src/assets/sfx`, sources and licences in `CREDITS.md`) and ship with the game, so it stays
  offline. They are not turned down while the voice speaks; the voice reads the card a moment later.
  The moving parts start after the "speaker delay" setting, so sound and picture stay in step on a
  Bluetooth speaker.
  They play inside the card's 8 seconds, so they never take rowing time.
- **"X of Y"**: the live screen shows which event this is ("3 of 8") in the top-left corner,
  and the card and result screens say "Event 3 of 8".
- **Bonus round** (on by default, "Last event ×2?" in Game settings): the last event counts
  double. The card, the live screen and the result screen all say so. Personal bests are judged on
  the normal points.
- **Rowing in sync**: when every rower's catch lands within a quarter of a second of the others, 3 strokes
  in a row, a rainbow glows behind the lanes, flashes on every shared catch and shows "🌈 IN SYNC ×5".
  It fades when someone is late or the room stops for 4 seconds. Needs 2 or more rowers; gives no points.
- **Power glow**: each lane glows in its rower's colour, brighter the harder they pull compared with
  their own warm-up power. The leader (in games with more than one rower) gets a golden glow and a
  gold shimmer sweeping across their lane.
- Every lane flashes on each stroke (so you see the erg counting), "ALL ON TARGET!" pops up when everyone hits the call at once,
  the last 5 seconds count down huge in the middle and a whistle ends each event. Result screens give up to 2 fun
  awards (Fastest off the mark, Big climber, Most on target, Hardest worker) and the leaderboard shows ▲ for climbers.
- **Looks designed**: eight drawn Christmas characters and a drawn picture for every event (no more emoji), the bundled Rubik font (works offline),
  a settings screen with three big choices (What kind of night? How long? How hard?) and everything else under
  **More options**, and a "How to play" loop on the title screen after 15 seconds without a key press.
- **Sounds like a show**: while people row, the game plays recorded band music (Christmas or normal, in Settings) whose beat follows the call: one bar per
  stroke with the kick on the catch, so at RATE 22 the kick comes 22 times a minute. Bells join when everyone is on
  target, it goes quiet on Freeze and Pause, and M turns it off. Settings has on/off and a volume slider for music and for sound effects separately. The voice picks the most natural English voice on
  the laptop (online "Natural" voices only when there is internet). At the end, **Save champion picture** saves a
  1920x1080 PNG of the podium for the club's social media.
- **Pre-flight check** button in the lobby: Bluetooth, sound test, voice test, full screen, screen-awake and who has joined.
  The laptop screen stays awake during a game, and the browser asks before closing the tab mid-game.
- Lanes keep one big number and one tuner bar that says what to do (UP / DOWN / FASTER / HARDER / SLOWER SLIDE),
  plus the points in big gold next to the name, with a "+40" that pops up when points land. Erg and connection
  details stay in the lobby (a lane only shows a 📡 signal when a real erg is reconnecting).
- Lobby shows each erg's **drag factor** and warns when one erg is far from the others.
- Real Concept2 PM5 over Bluetooth, with automatic reconnect; debug overlay (press **D**) with a
  timing check for rowing in sync later.
- Bots (Beginner, Steady, Show-off) now follow pressure calls, slow-slide and pause calls too.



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

- **SPACE** moves on: title → lobby → settings → warm-up → game. SPACE (or S) during the warm-up skips the rest of it.
- In the lobby each tile is one erg. Pick **Bot** (Beginner / Steady / Show-off), **Manual** or **Off**.
  A player joins by rowing 3 strokes. Click the avatar to change it, click the name to type one
  (pairs: "Kari & Ola").
- **Rowing alone** works too: only solo events are played, and your rival is your own best.
  The game remembers each person's best score on every event (per length and difficulty) and
  their best whole game. The intro card says "your best here is 640, beat it!", a gold 🏆 line on
  the points meter shows that score while you row, and the result shouts "New personal best!".
  Everyone gets a 🏆 badge for a new best, also in a group.
- Press **F** for full screen.

Coach keys during play:

| Key | What it does |
|-----|--------------|
| SPACE | next / start |
| P | pause / continue |
| S | void the live event or skip the current screen |
| M | music on/off |
| V | voice on/off |
| 1-8 | bot on/off for that erg (lobby only) |
| D | debug numbers |
| F | full screen |
| H | show or hide the key list (hidden while people row) |
| ESC | back to the lobby |

Manual rower keys (when one tile is set to Manual): **↑ ↓** rate, **← →** power, hold **E** for
"easy", **R** to stop/start rowing. There are sliders in the bottom-right corner too.

## Connecting a real PM5 (Bluetooth)

1. Double-click **`start-game-my-erg.bat`** (bots on ergs 2-4, erg 1 free for you), or open
   http://127.0.0.1:5173/?sim=2,3,4 in **Chrome or Edge**.
2. Make sure the PM5 is not connected to anything else: close ErgData / the Concept2 app on your phone
   (a PM5 talks to only one app at a time). Press a button on the PM5 to wake it.
3. In the lobby, click **Connect next erg** (bottom left), or **Connect erg** on a tile. A box opens listing nearby devices: pick **PM5 4xxxxxxxx**
   and click **Pair** / **Connect**.
4. The tile says **Row on this erg now!** and flashes in its colour on every stroke, so you can see which
   erg is which. After 3 strokes it says **Ready!**. On the PM5 just use **Just Row**.
   With several ergs: press **Connect next erg** once per erg. Empty tiles fill first, then real ergs
   replace bots. The game remembers which PM5 was on which tile, so next time the tile says
   "Pick PM5 430512345 in the list" (a numbered sticker on each erg makes this even easier).
   Picked a PM5 that is already on another tile? The tile says so. Pressed Cancel? The tile goes back to what it was.
5. If it drops out, the lane shows "Connection lost" and the game tries to reconnect by itself for
   about a minute. You can also click **Reconnect** in that lane. The game keeps going meanwhile.

How many ergs: press "Add erg" in the lobby (up to 8, before the game starts). A laptop's own Bluetooth is reliable for about 4 ergs. For more, or if Windows struggles with 4, a cheap USB Bluetooth 5.x dongle usually fixes it.

### Recording PM5 data (helps testing)

Press **D**, click **Record PM5 packets**, row for about a minute (change your rate a few times, and stop
for a bit), then click **Stop & save recording**. A `pm5-recording-….json` file is saved to Downloads.
Put it in `tests/fixtures/` (renamed to start with `pm5-`) and the tests check it automatically.

## Address-bar switches

Add these after the address, for example `http://127.0.0.1:5173/?sim=all&fast=1`:

- `?sim=all`: 4 ergs, all bots. `?sim=6` (5 to 8): that many bots.
- `?sim=2,3,4`: bots on ergs 2-4, erg 1 left free for your real PM5.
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
- `src/game/` the game: state machine (`machine.ts`), scoring rules (`scoring.ts`), events (`rounds/`,
  listed with their labels in `rounds/index.ts`), session builder (`session.ts`), warm-up baselines (`baseline.ts`).
- `src/erg/` rowing machines: shared types, simulator/bots, and (milestone 2) the PM5 Bluetooth adapter.
- `src/audio/` sound effects, voice calls and the volume mixer.
- `src/ui/` screens and styling. `src/i18n/en.ts` holds every piece of text.
- `src/config.ts` timings, tolerances and other numbers you may want to tweak.

The ORK logo goes in `public/ork-logo.jpg` (shown on the title screen if present; the star is drawn by the app).
