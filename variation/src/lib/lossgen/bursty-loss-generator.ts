import { CNULL, CPointer } from "../types";
import { getLossGenModule } from "./create";
import { LossGenModule } from "./types";

export class BurstyLossGenerator {
  readonly #module: LossGenModule;
  #state: CPointer;
  public static async create(seed?: number): Promise<BurstyLossGenerator> {
    const wasm = await getLossGenModule();
    if (seed !== undefined) {
      wasm._variation_lossgen_seed(seed);
    }
    const state = wasm._variation_lossgen_create();
    if (state === CNULL) {
      throw new Error("Could not allocate loss generator state");
    }
    return new BurstyLossGenerator(wasm, state);
  }

  private constructor(module: LossGenModule, state: CPointer) {
    this.#module = module;
    this.#state = state;
  }

  public sample(lossRatio: number): boolean {
    if (this.#state === CNULL) {
      throw new Error("Loss generator already disposed");
    }
    return this.#module._variation_lossgen_sample(this.#state, lossRatio) === 1;
  }

  public dispose(): void {
    if (this.#state === CNULL) return;
    this.#module._variation_lossgen_destroy(this.#state);
    this.#state = CNULL;
  }
}
