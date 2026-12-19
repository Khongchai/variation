Public fork of my internal tool.

Squoosh for audio, basically.  Something like this: https://www.soundonsound.com/reviews/sonnox-fraunhofer-pro-codec

Try it out: https://variation.app

## Running it locally

You need Node 20 or later (the Dockerfile uses 24) and pnpm 11.

```sh
git clone <repo-url>
cd variation/variation
pnpm install
pnpm dev
```

Then open http://localhost:3000.

The compiled codecs (`variation/public/*.wasm` and their JS glue in `variation/src/lib/*`) are committed, so the app runs without building any C code.

Other commands, run from `variation/`:

```sh
pnpm test     # vitest
pnpm build    # production build
pnpm lint
```

### Environment variables

Both are optional.

| Variable | Effect |
| --- | --- |
| `NEXT_PUBLIC_POSTHOG_KEY` | Turns on PostHog analytics. Without it, analytics stay off. |
| `NEXT_PUBLIC_AUDIO_BUFFER_DEBUG=true` | Shows the audio buffer debug panel. |

## Rebuilding the codecs

Only needed if you change LAME, Opus, libopusenc or FLAC. Their sources are git submodules under `codecs/`, and building them needs [Emscripten](https://emscripten.org/docs/getting_started/downloads.html) (`emcc` on your PATH).

```sh
git submodule update --init --recursive
./wasm-compile.sh          # release build
./wasm-compile-debug.sh    # debug build
```

Both scripts copy the new `.wasm` and `.js` files into `variation/`.

## Repo layout

| Path | What it is |
| --- | --- |
| `variation/` | The Next.js app |
| `codecs/` | Codec sources (git submodules) |
| `docs/` | ADRs and notes on how the codecs work |
| `specs/` | Design notes |
| `scripts/` | Browser benchmarks (each has its own README) |
| `sandbox/` | Experiments |

## License

MIT, see [LICENSE](LICENSE). The bundled codecs keep their own licenses.