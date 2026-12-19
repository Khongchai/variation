import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("./fixtures/", import.meta.url).pathname;
mkdirSync(dir, { recursive: true });

const stereoNoise = (seconds) =>
  `anoisesrc=d=${seconds}:c=pink:a=0.3:seed=1[l];anoisesrc=d=${seconds}:c=pink:a=0.3:seed=2[r];[l][r]amerge=inputs=2`;

const fixtures = [
  { name: "long-s16.wav", seconds: 1200, args: ["-ar", "48000", "-c:a", "pcm_s16le"] },
  { name: "short-s24.wav", seconds: 185, args: ["-ar", "44100", "-c:a", "pcm_s24le"] },
  { name: "long.mp3", seconds: 2400, args: ["-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", "-id3v2_version", "3", "-metadata", "title=bench"] },
  { name: "long.opus", seconds: 3600, args: ["-ar", "48000", "-c:a", "libopus", "-b:a", "128k"] },
];

for (const { name, seconds, args } of fixtures) {
  const out = join(dir, name);
  if (!existsSync(out)) {
    execFileSync(
      "ffmpeg",
      ["-hide_banner", "-loglevel", "error", "-y", "-filter_complex", stereoNoise(seconds), ...args, out],
      { stdio: "inherit" },
    );
  }
  console.log(`${name.padEnd(16)} ${(statSync(out).size / 1e6).toFixed(1)} MB`);
}
