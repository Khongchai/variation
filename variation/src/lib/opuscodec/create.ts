"use client";

import { OpusDecoder } from "./decoder";
import { OpusEncoder } from "./encoder";
import createOpusModule from "./opus.js";
import { InitializationFailed, OpusModule, OpusOptions } from "./types";
import { OPUS_WASM_URL } from "./wasm-url";
let opusModule: OpusModule | undefined = undefined;
async function getModule() {
  if (!opusModule) {
    const newModule = await createOpusModule({
      locateFile: (path: string) => {
        if (!path.endsWith(".wasm")) return path;
        // In the browser the wasm is served from /public. Under vitest/node
        // there is no dev server, and Emscripten falls back to fs.readFileSync,
        // so hand it the real on-disk path to the built artifact instead.
        return OPUS_WASM_URL.pathname;
      },
    });
    const ok = OpusModule.validate(newModule);
    if (!ok) {
      throw new InitializationFailed("Some methods are missing");
    }
    opusModule = newModule;
  }

  return opusModule;
}
export async function loadOpusModule(): Promise<OpusModule> {
  return getModule();
}

export async function createEncoderAndDecoder(options: OpusOptions) {
  const m = await getModule();
  const encoder = new OpusEncoder(m, options);
  const decoder = new OpusDecoder(m, options);
  return { encoder, decoder };
}
