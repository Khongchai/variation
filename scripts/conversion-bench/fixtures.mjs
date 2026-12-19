import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("./fixtures/", import.meta.url).pathname;
const ignored = new URL("../../ignored/", import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const SECONDS = 600;
const stereoNoise = (rate) =>
  `anoisesrc=d=${SECONDS}:c=pink:a=0.3:r=${rate}:seed=1[l];anoisesrc=d=${SECONDS}:c=pink:a=0.3:r=${rate}:seed=2[r];[l][r]amerge=inputs=2`;

const fixtures = [
  { name: "mp3-192k-44k.mp3", rate: 44100, args: ["-c:a", "libmp3lame", "-b:a", "192k"] },
  { name: "mp3-v0-44k.mp3", rate: 44100, args: ["-c:a", "libmp3lame", "-q:a", "0"] },
  { name: "opus-128k-48k.opus", rate: 48000, args: ["-c:a", "libopus", "-b:a", "128k"] },
  { name: "flac-16bit-44k.flac", rate: 44100, args: ["-c:a", "flac", "-sample_fmt", "s16"] },
  { name: "flac-24bit-96k.flac", rate: 96000, args: ["-c:a", "flac", "-sample_fmt", "s32", "-bits_per_raw_sample", "24"] },
];

for (const { name, rate, args } of fixtures) {
  const out = join(dir, name);
  if (!existsSync(out)) {
    execFileSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-y", "-filter_complex", stereoNoise(rate), "-ar", String(rate), ...args, out],
      { stdio: "inherit" },
    );
  }
}

if (existsSync(ignored)) {
  for (const name of readdirSync(ignored)) {
    if (!/\.(mp3|opus|ogg|flac)$/i.test(name)) continue;
    const out = join(dir, `real-${name}`);
    if (!existsSync(out)) copyFileSync(join(ignored, name), out);
  }
}

for (const name of readdirSync(dir).sort()) {
  console.log(`${name.padEnd(48)} ${(statSync(join(dir, name)).size / 1e6).toFixed(1)} MB`);
}
