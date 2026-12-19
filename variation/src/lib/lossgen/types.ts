import { CPointer, WasmRuntimeMethods } from "../types";

export type LossGenModule = WasmRuntimeMethods & {
  _variation_lossgen_create(): CPointer;
  _variation_lossgen_sample(state: CPointer, lossRatio: number): number;
  _variation_lossgen_destroy(state: CPointer): void;
  _variation_lossgen_seed(seed: number): void;
};

export const LossGenModule = {
  validate(obj: unknown): obj is LossGenModule {
    if (typeof obj !== "object" || obj === null) return false;
    const expectedKeys: string[] = Object.keys({
      HEAP16: 0,
      HEAPF32: 0,
      HEAPU8: 0,
      HEAP32: 0,
      _free: 0,
      _malloc: 0,
      _variation_lossgen_create: 0,
      _variation_lossgen_sample: 0,
      _variation_lossgen_destroy: 0,
      _variation_lossgen_seed: 0,
    } satisfies Record<keyof LossGenModule, 0>);
    const objKeys = Object.keys(obj);
    for (const expected of expectedKeys) {
      if (!objKeys.includes(expected)) {
        console.error(`method ${expected} is missing`);
        return false;
      }
    }
    return true;
  },
};

export class LossGenInitializationFailed extends Error {}
