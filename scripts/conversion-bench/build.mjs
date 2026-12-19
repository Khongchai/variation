import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("dist", { recursive: true });
await build({
  entryPoints: ["harness/bench.ts", "harness/worker.ts"],
  outdir: "dist",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  tsconfig: "tsconfig.json",
  external: ["fs", "path", "module", "url", "worker_threads", "node:*"],
  logLevel: "warning",
});
copyFileSync("harness/index.html", "dist/index.html");
