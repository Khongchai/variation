type Waiter = {
  resolve: () => void;
  reject: () => void;
};

export class CoundownLatch {
  #count = 0;
  readonly #drainWaiters: Array<Waiter> = [];

  public async act<T>(cb: () => Promise<T>): Promise<T> {
    this.#count++;
    try {
      return await cb();
    } finally {
      this.#count--;
      this.#maybeResolveDrainWaiters();
    }
  }

  /**
   *
   * @returns whether the operation has been cancelled.
   */
  public async waitForDrain(): Promise<void> {
    if (this.#count === 0) return;
    return await new Promise<void>((resolve, reject) =>
      this.#drainWaiters.push({ resolve, reject }),
    );
  }

  public clearWaiters() {
    this.#maybeRejectDrainWaiters();
  }

  #maybeRejectDrainWaiters() {
    if (this.#count <= 0) return;
    const drainWaiters = this.#drainWaiters.splice(0);
    for (const waiter of drainWaiters) {
      waiter.reject();
    }
  }

  #maybeResolveDrainWaiters() {
    if (this.#count > 0) return;
    const drainWaiters = this.#drainWaiters.splice(0);
    for (const waiter of drainWaiters) {
      waiter.resolve();
    }
  }
}
