/* eslint-disable @typescript-eslint/no-empty-object-type */
import { Mp3Decoder } from "./decoder";
import { LameOptions, Mp3Encoder } from "./encoder";
import createLameModule from "./lame.js";
import { InitializationFailed, LameModule } from "./types";
import { LAME_WASM_URL } from "./wasm-url";

let lameModule: LameModule | undefined = undefined;
async function getModule() {
  if (!lameModule) {
    const newModule = await createLameModule({
      locateFile: (path: string) => {
        if (!path.endsWith(".wasm")) return path;
        return LAME_WASM_URL.pathname;
      },
    });
    const ok = LameModule.validate(newModule);
    if (!ok) {
      throw new InitializationFailed("Some methods are missing");
    }
    lameModule = newModule;
  }

  return lameModule;
}
export async function createEncoderAndDecoder(options: LameOptions) {
  const m = await getModule();
  const encoder = new Mp3Encoder(m, options);
  const decoder = await Mp3Decoder.create();
  return { encoder, decoder };
}

export async function createEncoder(options: LameOptions) {
  const m = await getModule();
  const encoder = new Mp3Encoder(m, options);
  return encoder;
}
