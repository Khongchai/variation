export type EventBusSubscriber<T> = (e: T) => void;
export type Dispose = () => void;
export class SimpleEventBus<T> {
  #listeners: Set<EventBusSubscriber<T>> = new Set();

  public sub(l: (e: T) => void): Dispose {
    this.#listeners.add(l);
    return () => {
      this.#listeners.delete(l);
    };
  }

  public pub(e: T) {
    this.#listeners.forEach((l) => l(e));
  }

  public clear() {
    this.#listeners.clear();
  }

  public async waitFor(predicate: (e: T) => boolean) {
    let dispose = () => {};
    await new Promise<void>((resolve) => {
      dispose = this.sub((e) => {
        if (predicate(e)) {
          resolve();
          dispose();
        }
      });
    });
  }
}
