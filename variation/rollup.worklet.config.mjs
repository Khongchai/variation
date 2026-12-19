import { nodeResolve } from "@rollup/plugin-node-resolve";
import typescript from "@rollup/plugin-typescript";
import strip from "@rollup/plugin-strip";
import terser from "@rollup/plugin-terser";

const config = [
  // Entrypoint
  {
    input: "src/lib/codec-orchestrator/native-to-webview-audio/worker/index.ts",
    output: {
      file: "public/playback-worklet.js",
      format: "umd",
      name: "playback",
    },
    plugins: [
      nodeResolve(),
      typescript({
        tsconfig: false,
        target: "es2022",
        module: "esnext",
        moduleResolution: "bundler",
        strict: true,
        isolatedModules: true,
        verbatimModuleSyntax: true,
        sourceMap: true,
        include: [
          "src/lib/codec-orchestrator/native-to-webview-audio/worker/**/*.ts",
        ],
      }),
    ],
  },
].map((item) => {
  item.plugins = [
    nodeResolve(),
    typescript({ target: "es2022" }),
    terser(),
    strip(),
  ];
  return item;
});

export default config;
