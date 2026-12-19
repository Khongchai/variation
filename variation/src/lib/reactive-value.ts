export class ReactiveValue<T> {
  #value: T;
  #subscribers: Set<(value: T) => void>;

  public constructor(value: T) {
    this.#value = value;
    this.#subscribers = new Set();
  }

  public get value(): T {
    return this.#value;
  }

  public set value(value: T) {
    this.#value = value;
    this.#subscribers.forEach((subscriber) => subscriber(value));
  }

  public subscribe(subscriber: (value: T) => void): () => void {
    this.#subscribers.add(subscriber);
    return () => {
      this.#subscribers.delete(subscriber);
    };
  }

  public notifyChange(): void {
    this.#subscribers.forEach((subscriber) => subscriber(this.#value));
  }

  public unsubscribe(callback: (value: T) => void): void {
    this.#subscribers.delete(callback);
  }
}
