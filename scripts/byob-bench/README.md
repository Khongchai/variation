# byob-bench

Compares the file reads the app does today (`blob.slice().arrayBuffer()`) with `ReadableStreamBYOBReader` reading into a reused scratch buffer, in real Chromium, Firefox and WebKit via Playwright.

- `clones/lib/` — verbatim copies of the `variation/src/lib` files that read from a `File`, plus the type-only files they import.
- `byob/lib/` — the same files with only the read call swapped to BYOB. Diff against `clones/lib/` to see the change.
- `harness/` — in-page bench API (`window.bench.run`, `window.bench.probe`) and the waveform scan loop lifted from `waveform/worker.ts`.
- `run.mjs` — Playwright driver. First checks that every variant produces byte-identical output, then measures. Chromium also records CDP heap and ArrayBuffer backing-store size, renderer RSS, and GC trace events.

```sh
pnpm install
npx playwright install chromium firefox webkit
node fixtures.mjs
node build.mjs && node run.mjs --browsers=chromium,firefox,webkit --reps=3 --only=raw,waveform,wave-reader,mp3,ogg
```

Results are written to `results/`: `results.json` holds every rep, and stdout has the summary table.
