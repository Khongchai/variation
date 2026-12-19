/* eslint-disable @typescript-eslint/no-explicit-any */
type QueueItem<T> = {
  /**
   * operation name for debugging
   */
  name: string;
  thunk: () => Promise<T>;
  resolve: (v: T) => void;
  reject: (err: unknown) => void;
};
export class Queue {
  #waiting: Array<QueueItem<any>> = [];
  #active = false;
  public constructor() {}

  public add<T>(name: string, thunk: () => Promise<T>) {
    return new Promise<T>((resolve, reject) => {
      this.#waiting.push({ name, thunk, resolve, reject });
      this.#runNext();
    });
  }

  #runNext() {
    if (this.#waiting.length === 0) {
      return;
    }
    queueMicrotask(this.#doRunNext.bind(this));
  }

  #doRunNext() {
    if (this.#waiting.length === 0 || this.#active) {
      return;
    }
    const next = this.#waiting.shift();
    this.#active = true;
    if (!next) return;
    try {
      const result = next.thunk();
      result.then(
        (value) => {
          next.resolve(value);
          Promise.resolve().then(() => {
            this.#active = false;
            this.#runNext();
          });
        },
        (err) => {
          next.reject(err);
          Promise.resolve().then(() => {
            this.#active = false;
            this.#runNext();
          });
        },
      );
    } catch (err) {
      next.reject(err);
      Promise.resolve().then(() => {
        this.#active = false;
        this.#runNext();
      });
    }
  }
}
