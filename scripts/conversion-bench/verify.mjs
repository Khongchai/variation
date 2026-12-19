import { chromium } from "playwright";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join } from "node:path";

const root = new URL(".", import.meta.url).pathname;
const fixtures = join(root, "fixtures");
const dist = join(root, "dist");
const publicDir = join(root, "../../variation/public");
const files = readdirSync(fixtures).filter((n) => /\.(mp3|opus|ogg|flac)$/i.test(n)).sort();

function fnv1a(bytes) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

const types = { ".js": "text/javascript", ".html": "text/html", ".wasm": "application/wasm" };
const server = createServer((req, res) => {
  const path = req.url === "/" ? "/index.html" : decodeURIComponent(req.url.split("?")[0]);
  if (path === "/favicon.ico") return res.writeHead(204).end();
  const file = path.startsWith("/public/") ? join(publicDir, path.slice(8)) : join(dist, path);
  try {
    res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const browser = await chromium.launch({ channel: "chrome" });
const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${server.address().port}`);
const flacFiles = files.filter((n) => n.endsWith(".flac"));
await page.locator("#files").setInputFiles(flacFiles.map((n) => join(fixtures, n)));
const measured = await page.evaluate(() => window.bench.run({ reps: 0, sinks: ["hash"] }));
for (const name of flacFiles) {
  const got = measured.find((m) => m.file === name && m.sink === "hash");
  const reference = execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-i", join(fixtures, name), "-f", "f32le", "-c:a", "pcm_f32le", "-"], { maxBuffer: 1 << 30 });
  const expected = fnv1a(reference);
  console.log(`${name.padEnd(36)} ${got.dataHash === expected ? "identical to ffmpeg" : `MISMATCH ${got.dataHash} vs ${expected}`} (${reference.length} bytes)`);
}
await browser.close();
server.close();
