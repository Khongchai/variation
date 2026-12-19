export type WarmUpRequest = { type: "warm" };

export type WarmUpResponse =
  | { type: "warmed" }
  | { type: "failed"; message: string };

/**
 * Warm up to preload static asssets.
 */
export class WorkerWarmUp {
  public static async run(worker: Worker): Promise<void> {
    try {
      await new Promise<void>((resolve, reject) => {
        worker.onmessage = (event: MessageEvent<WarmUpResponse>) => {
          if (event.data.type === "warmed") resolve();
          if (event.data.type === "failed")
            reject(new Error(event.data.message));
        };
        worker.onerror = (event) => reject(new Error(event.message));
        worker.postMessage({ type: "warm" } satisfies WarmUpRequest);
      });
    } finally {
      worker.terminate();
    }
  }
}
