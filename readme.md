# AI Disclosure

I know many audiophiles are against AI. I'm leaving this disclosure here so you know which part to care about.

The codec orchestration design (the switching part) was mostly handcoded (99.999%!). It branched off from some design I did for SmartSoloist. orchestrator-2.png is the current design. /adr records some decisions I made while building this app.

Ai was primarily used for UI and to test and help me understand how each codec work behind the scenes. Docs in /howitworks is all AI. I don't "vibecode". Everything I understand everything in my codebase. Ask me.

With codec switching orchestration done though, adding more codecs will mostly be done using AI.

# Variation

Hear what an audio codec does to your file while it plays, then export with the settings you picked.

Squoosh for audio, basically. Similar to [Sonnox Fraunhofer Pro-Codec](https://www.soundonsound.com/reviews/sonnox-fraunhofer-pro-codec), but in the browser. Public fork of my internal tool.

**Try it:** https://variation.app

![Variation playing a FLAC file through the MP3 encoder](docs/screenshots/main.png)

## What it does

- Load WAV, FLAC, MP3 or Opus files. Drop them anywhere on the page, or pick them. Everything runs locally; files never leave your machine.
- Pick a codec: **MP3** (LAME), **Opus** (libopus), **WAV** or **FLAC**. Playback goes through the real encoder and decoder, compiled to WebAssembly.
- Change a setting and hear the result straight away, without restarting playback.
- Hold **Hear original** (or the `C` key) to switch back to the source for A/B comparison.
- The spectrogram shows the audio you're hearing, with the codec's lowpass cutoff marked. The size panel estimates the output file size.
- Export every loaded file with the current settings in one go.

### Codec settings

Each codec has a simple quality control and an **Advanced settings** section. For Opus, that includes the live packet mode, packet-loss simulation and loss recovery.

![Opus advanced settings at 64 kbps](docs/screenshots/opus-settings.png)

### FFmpeg command

**FFmpeg** shows the equivalent `ffmpeg` command for the current settings, so you can reproduce the result outside the browser.

![FFmpeg command for the current Opus settings](docs/screenshots/ffmpeg.png)

## Running it locally

Needs Node 20+ and pnpm 11.

```sh
git clone <repo-url>
cd variation/variation
pnpm install
pnpm dev
```

Open http://localhost:3000 and load your own files. The demo tracks are served from `asset.variation.app`, which doesn't allow requests from localhost.

The compiled codecs are committed (`variation/public/*.wasm` plus the JS glue in `variation/src/lib/`), so you don't need to build any C code.

| Command | |
| --- | --- |
| `pnpm dev` | Dev server |
| `pnpm test` | Unit tests (vitest) |
| `pnpm build` | Production build |
| `pnpm lint` | ESLint |

Set `NEXT_PUBLIC_AUDIO_BUFFER_DEBUG=true` to show the audio buffer debug panel.

## Rebuilding the codecs

Only needed if you change LAME, Opus, libopusenc or FLAC. Their sources are submodules under `codecs/`. Building them needs [Emscripten](https://emscripten.org/docs/getting_started/downloads.html).

```sh
git submodule update --init --recursive
./wasm-compile.sh          # or ./wasm-compile-debug.sh
```

The script copies the new `.wasm` and `.js` files into the app.

## Repo layout

| Path | |
| --- | --- |
| `variation/` | The Next.js app |
| `codecs/` | Codec sources (submodules) |
| `docs/` | ADRs and notes on LAME and Opus internals |
| `specs/` | Design notes |
| `scripts/` | Browser benchmarks, each with its own README |
| `sandbox/` | Experiments |

## License

MIT, see [LICENSE](LICENSE). The bundled codecs keep their own licenses.
