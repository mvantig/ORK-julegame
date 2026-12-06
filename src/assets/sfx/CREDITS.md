# Recorded sounds: sources and licences

The `cheer*.ogg` files are the crowd cheers, built from the recordings below. **Applause is CC0 1.0**
(public domain); **Gregor Quendel's crowd cheering is CC BY 4.0: keep the credit below with the game.**
CC BY 4.0 legal code: https://creativecommons.org/licenses/by/4.0/legalcode
CC0 legal code: https://creativecommons.org/publicdomain/zero/1.0/legalcode

## Sources

| Pack | Author | Page | Licence |
| --- | --- | --- | --- |
| Applause in a large hall or church | expl0it3r | https://opengameart.org/content/applause-in-a-large-hall-or-church | CC0 1.0 (downloaded 30 Nov 2026) |
| Free Crowd Cheering Sounds | Gregor Quendel | https://opengameart.org/content/free-crowd-cheering-sounds | CC BY 4.0 (downloaded 2 Dec 2026) |

## Crowd cheers

### cheer.ogg (2.8 s): end of every event, Power Ten

- Free Crowd Cheering Sounds: `04 - Strong cheering - II - Short` (from 5.6 s, faded)

### cheer-big.ogg (5.0 s): the winner on the podium

- Free Crowd Cheering Sounds: `03 - Strong cheering - I` (from 5.6 s)
- Applause in a large hall or church (from 3.0 s, at half volume)

### cheer-cup.ogg (6.5 s): the Team cup is full

- Free Crowd Cheering Sounds: `01 - Strong cheering and strong rhythmic cheering` (from 6.0 s)
- 1.50 s: Free Crowd Cheering Sounds: `08 - Rhythmic cheering` (from 8.0 s, at 60%)
- Applause in a large hall or church (from 3.0 s, at 55%)

Changes to Gregor Quendel's recordings: cut, faded, mixed with the applause above and
loudness-normalised (-14 LUFS, cheer-cup -13 LUFS).

Mixed with ffmpeg (each layer placed, panned and faded, then summed and limited to -1 dB).

## Countdown, GO, chimes, whistle, fanfare, drum roll (added 5 Dec 2026)

`beep.ogg`, `go.ogg`, `chime.ogg`, `sync.ogg`, `whistle.ogg`, `fanfare.ogg`, `fanfare-xmas.ogg`,
`drumroll.ogg` were made for Erg Party: the beeps and referee whistle are our own synthesis; the GO hit,
chimes, fanfares and drum roll are original notes played with the **MuseScore General** sound library
(MIT licence; some samples CC0 / public domain). Free to ship, no credit required.
How they were made: `tools/audio/`.

## Transitions (remade 6 Dec 2026)

`transition-sleigh.ogg`, `transition-snow.ogg`, `transition-gift.ogg`, `transition-stripes.ogg`,
`transition-final.ogg` are one ready-made mix each, timed to its animation in `src/ui/styles.css`
("Transitions"). They are original notes played with the **MuseScore General** sound library (MIT),
plus whooshes, booms, pops, boings and a slide whistle synthesised by our own script. The final one
also has a little of `cheer.ogg` in it (Gregor Quendel, CC BY 4.0, credited above).
How they were made, with every layer and its time: `tools/audio/transitions.py`.
