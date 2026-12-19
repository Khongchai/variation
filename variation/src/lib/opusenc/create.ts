"use client";

import { OggOpusFileEncoder } from "./encoder";
import createOpusEncModule from "./opusenc.js";
import { InitializationFailed, OpusEncModule, OpusEncOptions } from "./types";

let opusEncModule: OpusEncModule | undefined = undefined;
async function getModule() {
  if (!opusEncModule) {
    const newModule = await createOpusEncModule({
      locateFile: (path: string) => {
        if (!path.endsWith(".wasm")) return path;
        // In the browser the wasm is served from /public. Under vitest/node
        // there is no dev server, and Emscripten falls back to fs.readFileSync,
        // so hand it the real on-disk path to the built artifact instead.
        return new URL("../../../public/opusenc.wasm", import.meta.url)
          .pathname;
      },
    });
    const ok = OpusEncModule.validate(newModule);
    if (!ok) {
      throw new InitializationFailed("Some methods are missing");
    }
    opusEncModule = newModule;
  }

  return opusEncModule;
}

export async function createFileEncoder(options: OpusEncOptions) {
  const m = await getModule();
  return new OggOpusFileEncoder(m, options);
}
