import { chromium, firefox, webkit } from "playwright";
import { createServer } from "node:http";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { join } from "node:path";

const root = new URL(".", import.meta.url).pathname;
const fixtures = join(root, "fixtures");
const dist = join(root, "dist");
const results = join(root, "results");
mkdirSync(results, { recursive: true });

const flags = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  }),
);
const engines = (flags.browsers ?? "chromium,firefox,webkit").split(",");
const reps = Number(flags.reps ?? 3);
const only = flags.only ? flags.only.split(",") : null;

const KiB = 1024;
const MiB = 1024 * KiB;
const rawVariants = ["slice", "byob-loop", "byob-min"];
const specs = [
  ...[
    ["64k", 64 * KiB],
    ["256k", 256 * KiB],
    ["1m", MiB],
    ["4m", 4 * MiB],
  ].map(([label, chunkBytes]) => ({
    id: `raw-${label}`,
    scenario: "raw",
    fixture: "long-s16.wav",
    chunkBytes,
    variants: rawVariants,
  })),
  { id: "raw-stream", scenario: "raw", fixture: "long-s16.wav", variants: ["stream"] },
  { id: "waveform-s16", scenario: "waveform", fixture: "long-s16.wav", variants: ["current", "byob", "byob-min"] },
  { id: "waveform-s24", scenario: "waveform", fixture: "short-s24.wav", variants: ["current", "byob", "byob-min"] },
  { id: "wave-reader", scenario: "wave-reader", fixture: "long-s16.wav", variants: ["current", "byob"] },
  { id: "mp3", scenario: "mp3", fixture: "long.mp3", variants: ["current", "byob", "byob-min"] },
  { id: "ogg", scenario: "ogg", fixture: "long.opus", variants: ["current", "byob", "byob-min"] },
].filter((s) => !only || only.some((o) => s.id.startsWith(o)));

function fnv1a(bytes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16).padStart(8, "0")}:${bytes.length}`;
}

const expectedRaw = {};
for (const s of specs.filter((s) => s.scenario === "raw")) {
  expectedRaw[s.fixture] ??= fnv1a(readFileSync(join(fixtures, s.fixture)));
}

const server = createServer((req, res) => {
  const path = req.url === "/" ? "/index.html" : req.url.split("?")[0];
  try {
    const body = readFileSync(join(dist, path));
    res.writeHead(200, {
      "Content-Type": path.endsWith(".js") ? "text/javascript" : "text/html",
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "require-corp",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const origin = `http://127.0.0.1:${server.address().port}`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const execFileAsync = promisify(execFile);

async function rssKiB(pids) {
  if (pids.length === 0) return 0;
  try {
    const { stdout } = await execFileAsync("ps", ["-o", "rss=", "-p", pids.join(",")]);
    return stdout.split("\n").reduce((n, l) => n + (Number(l.trim()) || 0), 0);
  } catch {
    return 0;
  }
}

const GC_NAMES = new Set(["MinorGC", "MajorGC"]);

function summariseGc(trace) {
  const events = JSON.parse(trace.toString()).traceEvents ?? [];
  const out = { minor: 0, major: 0, ms: 0, freedMiB: 0 };
  for (const e of events) {
    if (!GC_NAMES.has(e.name) || e.ph !== "X") continue;
    if (e.name === "MinorGC") out.minor++;
    else out.major++;
    out.ms += (e.dur ?? 0) / 1000;
    const before = e.args?.usedHeapSizeBefore;
    const after = e.args?.usedHeapSizeAfter;
    if (before != null && after != null) out.freedMiB += (before - after) / MiB;
  }
  return out;
}

async function measureChromium(browser, page, fn) {
  const cdp = await page.context().newCDPSession(page);
  const browserCdp = await browser.newBrowserCDPSession();
  await browser.startTracing(page, {
    categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "v8"],
  });
  await cdp.send("HeapProfiler.enable");
  await cdp.send("HeapProfiler.collectGarbage");
  const base = await cdp.send("Runtime.getHeapUsage");
  const { processInfo } = await browserCdp.send("SystemInfo.getProcessInfo");
  const pids = processInfo.filter((p) => p.type === "renderer").map((p) => p.id);
  const baseRss = await rssKiB(pids);
  const peak = { used: base.usedSize, backing: base.backingStorageSize ?? 0, rss: baseRss };
  let polling = true;
  const heapLoop = (async () => {
    while (polling) {
      try {
        const h = await cdp.send("Runtime.getHeapUsage");
        peak.used = Math.max(peak.used, h.usedSize);
        peak.backing = Math.max(peak.backing, h.backingStorageSize ?? 0);
      } catch {}
      await sleep(20);
    }
  })();
  const rssLoop = (async () => {
    while (polling) {
      peak.rss = Math.max(peak.rss, await rssKiB(pids));
      await sleep(50);
    }
  })();
  const result = await fn();
  polling = false;
  await Promise.all([heapLoop, rssLoop]);
  const gc = summariseGc(await browser.stopTracing());
  await browserCdp.detach();
  return {
    ...result,
    peakHeapUsedDeltaMiB: (peak.used - base.usedSize) / MiB,
    peakBackingStoreDeltaMiB: base.backingStorageSize == null ? null : (peak.backing - base.backingStorageSize) / MiB,
    peakRendererRssDeltaMiB: (peak.rss - baseRss) / KiB,
    gc,
  };
}

async function runOnce(engine, browser, spec, variant, mode) {
  const context = await browser.newContext();
  const page = await context.newPage();
  try {
    await page.goto(origin);
    await page.setInputFiles("#file", join(fixtures, spec.fixture));
    const call = () =>
      page.evaluate((o) => window.bench.run(o), {
        scenario: spec.scenario,
        variant,
        mode,
        chunkBytes: spec.chunkBytes,
      });
    if (engine === "chromium" && mode === "measure") {
      return await measureChromium(browser, page, call);
    }
    return await call();
  } finally {
    await context.close();
  }
}

const median = (xs) => {
  const v = xs.filter((x) => x != null).sort((a, b) => a - b);
  return v.length ? v[Math.floor(v.length / 2)] : null;
};

const launchers = { chromium, firefox, webkit };
const report = { reps, fixtures: {}, engines: {} };
for (const s of specs) report.fixtures[s.fixture] = readFileSync(join(fixtures, s.fixture)).length;

for (const engine of engines) {
  const browser = await launchers[engine].launch();
  const out = { version: browser.version(), probe: null, specs: {} };
  report.engines[engine] = out;
  console.log(`\n=== ${engine} ${out.version} ===`);
  {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(origin);
    await page.setInputFiles("#file", join(fixtures, "long-s16.wav"));
    out.probe = await page.evaluate(() => window.bench.probe());
    await context.close();
    console.log("probe", JSON.stringify(out.probe, null, 1));
  }
  for (const spec of specs) {
    const entry = { variants: {} };
    out.specs[spec.id] = entry;
    const digests = {};
    for (const variant of spec.variants) {
      try {
        digests[variant] = (await runOnce(engine, browser, spec, variant, "validate")).digest;
      } catch (error) {
        digests[variant] = `ERROR ${error.message.split("\n")[0]}`;
      }
    }
    const expected = spec.scenario === "raw" ? expectedRaw[spec.fixture] : digests[spec.variants[0]];
    entry.digests = digests;
    entry.expected = expected;
    entry.valid = Object.values(digests).every((d) => d === expected);
    const runs = Object.fromEntries(spec.variants.map((v) => [v, []]));
    for (let r = 0; r < reps; r++) {
      for (const variant of spec.variants) {
        if (digests[variant].startsWith("ERROR")) continue;
        runs[variant].push(await runOnce(engine, browser, spec, variant, "measure"));
      }
    }
    for (const variant of spec.variants) {
      const rs = runs[variant];
      if (rs.length === 0) {
        entry.variants[variant] = { error: digests[variant] };
        continue;
      }
      entry.variants[variant] = {
        ms: median(rs.map((r) => r.ms)),
        calls: rs[0].calls,
        underlyingReads: rs[0].underlyingReads,
        peakHeapUsedDeltaMiB: median(rs.map((r) => r.peakHeapUsedDeltaMiB)),
        peakBackingStoreDeltaMiB: median(rs.map((r) => r.peakBackingStoreDeltaMiB)),
        peakRendererRssDeltaMiB: median(rs.map((r) => r.peakRendererRssDeltaMiB)),
        gcMinor: median(rs.map((r) => r.gc?.minor)),
        gcMajor: median(rs.map((r) => r.gc?.major)),
        gcMs: median(rs.map((r) => r.gc?.ms)),
        raw: rs,
      };
    }
    const fmt = (x, d = 1) => (x == null ? "-" : x.toFixed(d));
    console.log(`\n${spec.id} (${spec.fixture}) valid=${entry.valid}`);
    for (const [variant, v] of Object.entries(entry.variants)) {
      if (v.error) {
        console.log(`  ${variant.padEnd(10)} ${v.error}`);
        continue;
      }
      console.log(
        `  ${variant.padEnd(10)} ${fmt(v.ms, 0).padStart(7)} ms  reads=${String(v.underlyingReads ?? v.calls).padStart(6)}  heapΔ=${fmt(v.peakHeapUsedDeltaMiB).padStart(6)}  backingΔ=${fmt(v.peakBackingStoreDeltaMiB).padStart(6)}  rssΔ=${fmt(v.peakRendererRssDeltaMiB).padStart(6)} MiB  gc=${v.gcMinor ?? "-"}/${v.gcMajor ?? "-"} (${fmt(v.gcMs)} ms)  digest=${digests[variant]}`,
      );
    }
  }
  await browser.close();
  writeFileSync(join(results, "results.json"), JSON.stringify(report, null, 1));
}

server.close();
console.log(`\nwrote ${join(results, "results.json")}`);
