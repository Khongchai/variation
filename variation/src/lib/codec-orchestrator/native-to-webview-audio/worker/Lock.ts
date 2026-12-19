/**
 * A simple lock implementation.
 *
 * This is used to prevent the worklet from processing audio data while seeking.
 */
export class Lock {
  #locked: boolean;

  public constructor() {
    this.#locked = false;
  }

  public lock() {
    this.#locked = true;
  }

  public get isLocked() {
    return this.#locked;
  }

  public unlock() {
    this.#locked = false;
  }
}
