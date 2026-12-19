import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";

mkdirSync("dist", { recursive: true });
await build({
  entryPoints: ["harness/bench.ts"],
  outfile: "dist/bench.js",
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  tsconfig: "tsconfig.json",
  logLevel: "warning",
});
copyFileSync("harness/index.html", "dist/index.html");
