# conversion-bench

Measures how long an import takes to convert MP3, Opus and FLAC files into a 32-bit float WAV in OPFS, in real Chromium, Firefox and WebKit via Playwright. Results: `RESULTS.md`.

- `harness/worker.ts` — runs one conversion per new worker, as the app does, writing through an OPFS sync access handle (`opfs`), skipping the writes (`none`), or hashing the samples (`hash`, used by `verify.mjs`).
- The converters are the app's own `Mp3ToPcm`, `OpusToPcm`, `FlacToPcm` and `PcmWavWriter`, imported from `variation/src` directly.
- `verify.mjs` — checks that `FlacToPcm`'s samples are bit-identical to ffmpeg's `f32le` decode.
- `fixtures.mjs` — 10-minute stereo pink-noise files, plus any audio files in `/ignored`.

```sh
pnpm install
node fixtures.mjs
node build.mjs && node verify.mjs
node run.mjs --browsers=chromium,firefox,webkit --reps=3
```

The wasm files are served from `variation/public`, so build the codecs first (`wasm-compile.sh` at the repo root).
