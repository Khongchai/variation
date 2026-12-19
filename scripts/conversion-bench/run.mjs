import { chromium, firefox, webkit } from "playwright";
import { createServer } from "node:http";
import { readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { extname, join } from "node:path";

const root = new URL(".", import.meta.url).pathname;
const fixtures = join(root, "fixtures");
const dist = join(root, "dist");
const publicDir = join(root, "../../variation/public");
const results = join(root, "results");
mkdirSync(results, { recursive: true });

const flags = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  }),
);
const engines = (flags.browsers ?? "chromium").split(",");
const reps = Number(flags.reps ?? 3);
const sinks = (flags.sinks ?? "opfs,none").split(",");

const types = { ".js": "text/javascript", ".html": "text/html", ".wasm": "application/wasm" };
const server = createServer((req, res) => {
  const path = req.url === "/" ? "/index.html" : decodeURIComponent(req.url.split("?")[0]);
  if (path === "/favicon.ico") return res.writeHead(204).end();
  const file = path.startsWith("/public/") ? join(publicDir, path.slice(8)) : join(dist, path);
  try {
    const body = readFileSync(file);
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const files = readdirSync(fixtures).filter((n) => /\.(mp3|opus|ogg|flac)$/i.test(n)).sort();
const launchers = { chromium, firefox, webkit };
const all = {};
for (const engine of engines) {
  const launchOptions = engine === "chromium" && flags.chrome !== "bundled" ? { channel: "chrome" } : {};
  const versionProbe = await launchers[engine].launch(launchOptions);
  const version = versionProbe.version();
  await versionProbe.close();
  const profile = join(results, `${engine}-profile`);
  rmSync(profile, { recursive: true, force: true });
  const context = await launchers[engine].launchPersistentContext(profile, launchOptions);
  const page = context.pages()[0] ?? (await context.newPage());
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  await page.goto(origin);
  await page.locator("#files").setInputFiles(files.map((n) => join(fixtures, n)));
  const probe = await page.evaluate(() => window.bench.probe());
  console.log(`${engine} ${version} — ${files.length} files, ${reps} reps`);
  try {
    const measurements = await page.evaluate((o) => window.bench.run(o), { reps, sinks });
    all[engine] = { version: version, probe, measurements, errors };
  } catch (error) {
    all[engine] = { version: version, probe, error: String(error), errors };
    console.log(`  failed: ${error}`);
  }
  await context.close();
  rmSync(profile, { recursive: true, force: true });
}
server.close();
writeFileSync(join(results, "results.json"), JSON.stringify(all, null, 2));

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};
const mb = (bytes) => (bytes / 1e6).toFixed(1);
const ms = (value) => Math.round(value).toLocaleString("en-US");
const codecOf = (name) => (/\.mp3$/i.test(name) ? "MP3" : /\.(opus|ogg)$/i.test(name) ? "Opus" : "FLAC");

const lines = [];
lines.push("# Conversion to WAV in OPFS: timing");
lines.push("");
lines.push(`Run on ${new Date().toISOString().slice(0, 10)} · ${cpus()[0].model} · ${cpus().length} cores · ${Math.round(totalmem() / 2 ** 30)} GB RAM · ${reps} measured runs per row (median shown), after one warm-up run.`);
lines.push("");
lines.push("Each run does what an import does today: start a new worker, decode the whole file, interleave into 32-bit float WAV, and write it to an OPFS file through a sync access handle (`opfs`). The `decode only` column runs the same converter with the OPFS writes skipped, so the difference is the cost of writing to disk.");
lines.push("");
lines.push("Each browser runs with a profile saved to disk (`launchPersistentContext`). Playwright's default in-memory WebKit context rejects every OPFS write with \"The operation failed for an unknown transient reason\"; with a saved profile, as in real Safari, OPFS works.");
lines.push("");
lines.push("All three use the app's converters unchanged: `Mp3ToPcm`, `OpusToPcm` and `FlacToPcm` from `variation/src/lib/pcm-source-file/opfs/`. `FlacToPcm` is one call into libFLAC (`variation_flac_convert`) that pulls input through `FileReaderSync` and pushes decoded samples into `PcmWavWriter`.");
lines.push("");
lines.push("`FlacToPcm`'s decoded samples are bit-identical to ffmpeg's `f32le` decode for every FLAC file here (`node verify.mjs`).");
for (const [engine, data] of Object.entries(all)) {
  lines.push("");
  lines.push(`## ${engine} ${data.version}`);
  lines.push("");
  if (data.error) {
    lines.push(`Failed: ${data.error}`);
    continue;
  }
  lines.push("| File | Codec | Size | Audio | WAV written | Import (new worker → OPFS) | Per audio minute | Faster than real time | Decode only | OPFS write share |");
  lines.push("|---|---|---|---|---|---|---|---|---|---|");
  const byFile = Map.groupBy(data.measurements, (m) => m.file);
  for (const [file, rows] of byFile) {
    const opfs = rows.filter((r) => r.sink === "opfs");
    const none = rows.filter((r) => r.sink === "none");
    const sample = opfs[0] ?? none[0];
    const minutes = sample.frames / sample.sampleRate / 60;
    const importMs = opfs.length ? median(opfs.map((r) => r.endToEndMs)) : NaN;
    const decodeMs = none.length ? median(none.map((r) => r.endToEndMs)) : NaN;
    const audio = `${Math.floor(minutes)}:${String(Math.round((minutes % 1) * 60)).padStart(2, "0")} · ${sample.sampleRate / 1000} kHz · ${sample.channels} ch`;
    lines.push(
      `| ${file} | ${codecOf(file)} | ${mb(sample.bytes)} MB | ${audio} | ${mb(sample.wavBytes)} MB | **${ms(importMs)} ms** | ${ms(importMs / minutes)} ms | ${Math.round((minutes * 60000) / importMs)}× | ${ms(decodeMs)} ms | ${Math.round(((importMs - decodeMs) / importMs) * 100)}% |`,
    );
  }
  if (data.errors.length) {
    lines.push("");
    lines.push(`Console errors: ${data.errors.slice(0, 5).join(" · ")}`);
  }
}
lines.push("");
lines.push("Reproduce:");
lines.push("");
lines.push("```sh");
lines.push("pnpm install");
lines.push("node fixtures.mjs");
lines.push(`node build.mjs && node run.mjs --browsers=${engines.join(",")} --reps=${reps}`);
lines.push("```");
writeFileSync(join(root, "RESULTS.md"), lines.join("\n") + "\n");
console.log(lines.join("\n"));
