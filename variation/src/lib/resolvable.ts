/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Useful for when Promise and the resolve function don't happen at the same place in the code.
 *
 * ```ts
 * const resolvable = new Resolvable<number>();
 *
 * resolvable.wait().then((value) => {...});
 *
 * resolvable.resolve(1);
 * ```
 */
export class Resolvable<T> {
  #promise: Promise<T>;
  #resolve!: (value: T) => void;
  #isResolved = false;
  #reject!: (reason: any) => void;
  #timeoutId?: number;

  public constructor() {
    this.#promise = new Promise<T>((resolve) => {
      this.#reject = (reason) => {
        throw reason;
      };
      this.#resolve = resolve;
    });
  }

  public resolve(value: T) {
    this.#clearTimeout();
    this.#resolve(value);
    this.#isResolved = true;
  }

  public reject(reason: any) {
    this.#clearTimeout();
    this.#reject(reason);
  }

  public wait(): Promise<T> {
    return this.#promise;
  }

  #clearTimeout() {
    if (this.#timeoutId == null) return;
    window.clearTimeout(this.#timeoutId);
  }

  public get isResolved(): boolean {
    return this.#isResolved;
  }
}
