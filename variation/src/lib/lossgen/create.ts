"use client";

import createLossGenModule from "./lossgen.js";
import { LossGenInitializationFailed, LossGenModule } from "./types";

let lossGenModule: LossGenModule | undefined = undefined;

export async function getLossGenModule(): Promise<LossGenModule> {
  if (!lossGenModule) {
    const created = await createLossGenModule({
      locateFile: (path: string) => {
        if (!path.endsWith(".wasm")) return path;
        return new URL("../../../public/lossgen.wasm", import.meta.url)
          .pathname;
      },
    });
    if (!LossGenModule.validate(created)) {
      throw new LossGenInitializationFailed("Some methods are missing");
    }
    lossGenModule = created;
  }
  return lossGenModule;
}
