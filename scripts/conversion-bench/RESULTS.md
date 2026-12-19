# Conversion to WAV in OPFS: timing

Run on 2026-10-04 · Apple M4 · 10 cores · 16 GB RAM · 3 measured runs per row (median shown), after one warm-up run.

Each run does what an import does today: start a new worker, decode the whole file, interleave into 32-bit float WAV, and write it to an OPFS file through a sync access handle (`opfs`). The `decode only` column runs the same converter with the OPFS writes skipped, so the difference is the cost of writing to disk.

Each browser runs with a profile saved to disk (`launchPersistentContext`). Playwright's default in-memory WebKit context rejects every OPFS write with "The operation failed for an unknown transient reason"; with a saved profile, as in real Safari, OPFS works.

All three use the app's converters unchanged: `Mp3ToPcm`, `OpusToPcm` and `FlacToPcm` from `variation/src/lib/pcm-source-file/opfs/`. `FlacToPcm` is one call into libFLAC (`variation_flac_convert`) that pulls input through `FileReaderSync` and pushes decoded samples into `PcmWavWriter`.

`FlacToPcm`'s decoded samples are bit-identical to ffmpeg's `f32le` decode for every FLAC file here (`node verify.mjs`).

## chromium 154.0.8037.97

| File | Codec | Size | Audio | WAV written | Import (new worker → OPFS) | Per audio minute | Faster than real time | Decode only | OPFS write share |
|---|---|---|---|---|---|---|---|---|---|
| flac-16bit-44k.flac | FLAC | 81.5 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **476 ms** | 48 ms | 1261× | 401 ms | 16% |
| flac-24bit-96k.flac | FLAC | 292.3 MB | 10:00 · 96 kHz · 2 ch | 460.8 MB | **1,155 ms** | 115 ms | 520× | 1,018 ms | 12% |
| mp3-192k-44k.mp3 | MP3 | 14.4 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **846 ms** | 85 ms | 709× | 774 ms | 9% |
| mp3-v0-44k.mp3 | MP3 | 18.1 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **885 ms** | 88 ms | 678× | 838 ms | 5% |
| opus-128k-48k.opus | Opus | 8.7 MB | 10:00 · 48 kHz · 2 ch | 230.4 MB | **932 ms** | 93 ms | 644× | 859 ms | 8% |
| real-Neptune.flac | FLAC | 45.1 MB | 11:44 · 44.1 kHz · 2 ch | 248.5 MB | **530 ms** | 45 ms | 1328× | 476 ms | 10% |
| real-Serenade on a Dream.flac | FLAC | 3.6 MB | 0:39 · 44.1 kHz · 2 ch | 13.9 MB | **47 ms** | 71 ms | 845× | 36 ms | 23% |
| real-Shine.flac | FLAC | 4.2 MB | 0:51 · 44.1 kHz · 2 ch | 18.1 MB | **52 ms** | 60 ms | 992× | 44 ms | 15% |

## firefox 155.0

| File | Codec | Size | Audio | WAV written | Import (new worker → OPFS) | Per audio minute | Faster than real time | Decode only | OPFS write share |
|---|---|---|---|---|---|---|---|---|---|
| flac-16bit-44k.flac | FLAC | 81.5 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **466 ms** | 47 ms | 1288× | 415 ms | 11% |
| flac-24bit-96k.flac | FLAC | 292.3 MB | 10:00 · 96 kHz · 2 ch | 460.8 MB | **1,154 ms** | 115 ms | 520× | 1,065 ms | 8% |
| mp3-192k-44k.mp3 | MP3 | 14.4 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **869 ms** | 87 ms | 690× | 828 ms | 5% |
| mp3-v0-44k.mp3 | MP3 | 18.1 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **941 ms** | 94 ms | 638× | 891 ms | 5% |
| opus-128k-48k.opus | Opus | 8.7 MB | 10:00 · 48 kHz · 2 ch | 230.4 MB | **1,018 ms** | 102 ms | 589× | 952 ms | 6% |
| real-Neptune.flac | FLAC | 45.1 MB | 11:44 · 44.1 kHz · 2 ch | 248.5 MB | **571 ms** | 49 ms | 1234× | 508 ms | 11% |
| real-Serenade on a Dream.flac | FLAC | 3.6 MB | 0:39 · 44.1 kHz · 2 ch | 13.9 MB | **48 ms** | 73 ms | 820× | 38 ms | 21% |
| real-Shine.flac | FLAC | 4.2 MB | 0:51 · 44.1 kHz · 2 ch | 18.1 MB | **56 ms** | 66 ms | 916× | 48 ms | 14% |

## webkit 26.6

| File | Codec | Size | Audio | WAV written | Import (new worker → OPFS) | Per audio minute | Faster than real time | Decode only | OPFS write share |
|---|---|---|---|---|---|---|---|---|---|
| flac-16bit-44k.flac | FLAC | 81.5 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **414 ms** | 41 ms | 1449× | 332 ms | 20% |
| flac-24bit-96k.flac | FLAC | 292.3 MB | 10:00 · 96 kHz · 2 ch | 460.8 MB | **902 ms** | 90 ms | 665× | 826 ms | 8% |
| mp3-192k-44k.mp3 | MP3 | 14.4 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **803 ms** | 80 ms | 747× | 764 ms | 5% |
| mp3-v0-44k.mp3 | MP3 | 18.1 MB | 10:00 · 44.1 kHz · 2 ch | 211.7 MB | **864 ms** | 86 ms | 694× | 828 ms | 4% |
| opus-128k-48k.opus | Opus | 8.7 MB | 10:00 · 48 kHz · 2 ch | 230.4 MB | **861 ms** | 86 ms | 697× | 816 ms | 5% |
| real-Neptune.flac | FLAC | 45.1 MB | 11:44 · 44.1 kHz · 2 ch | 248.5 MB | **408 ms** | 35 ms | 1727× | 369 ms | 10% |
| real-Serenade on a Dream.flac | FLAC | 3.6 MB | 0:39 · 44.1 kHz · 2 ch | 13.9 MB | **41 ms** | 62 ms | 960× | 38 ms | 7% |
| real-Shine.flac | FLAC | 4.2 MB | 0:51 · 44.1 kHz · 2 ch | 18.1 MB | **50 ms** | 58 ms | 1026× | 46 ms | 8% |

Reproduce:

```sh
pnpm install
node fixtures.mjs
node build.mjs && node run.mjs --browsers=chromium,firefox,webkit --reps=3
```
