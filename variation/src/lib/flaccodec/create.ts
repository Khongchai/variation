import createFlacModule from "./flac.js";
import { FlacModule } from "./types";
import { FLAC_WASM_URL } from "./wasm-url";

let flacModule: Promise<FlacModule> | null = null;

export function loadFlacModule(): Promise<FlacModule> {
  flacModule ??= createFlacModule({
    locateFile: (path: string) => {
      if (!path.endsWith(".wasm")) return path;
      return FLAC_WASM_URL.pathname;
    },
  })
    .then((module: unknown) => {
      if (!FlacModule.validate(module)) {
        throw new Error("FLAC module is missing exported functions");
      }
      return module;
    })
    .catch((error: unknown) => {
      flacModule = null;
      throw error;
    });
  return flacModule;
}
