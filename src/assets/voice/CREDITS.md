# Announcer voices: source and licence

Every line in `santa/` and `announcer/` was made for this game with **Kokoro-82M**, a free
text-to-speech model, run offline (no online service, no account).

| Part | Source | Licence |
| --- | --- | --- |
| Kokoro-82M model and voices (`am_santa`, `am_michael`) | https://github.com/hexgrad/kokoro (ONNX files from https://github.com/thewh1teagle/kokoro-onnx) | Apache 2.0: the generated speech can be used in a public or paid app, no credit required |
| The words | This game's own lines (`src/i18n/en.ts`, `src/game/quiz.ts`) | Ours |

The Santa voice is a generic jolly character voice, not an imitation of any real person.
How to record the lines again: `tools/audio/README.md`.
