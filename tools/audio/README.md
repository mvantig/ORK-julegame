# How the recorded music and effects were made

These scripts made `src/assets/music/*.ogg` and the newer effects in `src/assets/sfx/`
(beep, go, chime, sync, whistle, fanfare, fanfare-xmas, drumroll). They are kept so a sound can be
changed and remade. The game does not run them.

Needs Python 3 with `mido`, `numpy`, `soundfile`, plus `fluidsynth`, `ffmpeg` and the
MuseScore General sound library (`musescore-general-soundfont` on Debian/Ubuntu).
Paths inside the scripts point at a scratch folder (`/tmp/work`): change them to suit.

- `compose.py`: the tunes, written note by note (race loop, lobby loops, podium fanfare).
- `sfx.py`: beeps, GO hit, chimes, referee whistle.
- `build_game_assets.py music|sfx`: renders the game files. Race loops are 8 bars, one per even
  rate 16 to 38, folded so they loop without a gap, and loudness-matched.
- `transitions.py`: the five transition sounds (`src/assets/sfx/transition-*.ogg`), each built
  from orchestral parts and our own whooshes and hits, timed to its animation. This one runs as is:
  `python3 tools/audio/transitions.py` (it writes straight into `src/assets/sfx`).
