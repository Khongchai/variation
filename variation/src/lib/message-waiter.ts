/* eslint-disable @typescript-eslint/no-explicit-any */

export type WithRequestId<T> = T & { __requestId?: string };
export type ListenerPort = {
  removeEventListener: (msg: "message", cb: (e: { data: any }) => void) => void;
  addEventListener: (msg: "message", cb: (e: { data: any }) => void) => void;
  postMessage: (e: any, transferrables: Transferable[]) => void;
};

export class MessageWaiter {
  #listenerPort: ListenerPort;
  #idPrefix: string;
  #id: number;
  static readonly #REQ_ID_KEY = "__requestId";

  #resolvers: Map<
    string,
    { resolve: (v: any) => void; reject: (err: Error) => void }
  > = new Map();

  public dispose: () => void;

  public constructor(
    listenerPort: ListenerPort,
    idPrefix: string,
    idValue: number,
  ) {
    this.#listenerPort = listenerPort;
    this.#idPrefix = idPrefix;
    this.#id = idValue;
    const listener = (e: { data: Record<string, unknown> }) => {
      const reqId = e.data?.[MessageWaiter.#REQ_ID_KEY];
      if (typeof reqId !== "string") return;

      const r = this.#resolvers.get(reqId);
      if (!r) return;

      this.#resolvers.delete(reqId);
      r.resolve(e.data);
    };

    this.dispose = () => {
      this.#listenerPort.removeEventListener("message", listener);

      // one invariant we can test in TLA+! assert that upon dispose, no one is left pending!
      for (const [id, r] of this.#resolvers.entries()) {
        r.reject(
          new Error(
            `MessageWaiter was disposed while request ${id} was pending.`,
          ),
        );
      }
      this.#resolvers.clear();
    };

    this.#listenerPort.addEventListener("message", listener);
  }

  public sendAndWait(
    message: Record<string, unknown>,
    transferrables?: Transferable[],
  ): Promise<unknown> {
    return new Promise((resolve, reject) => {
      const id = this.#getAndBumpId();

      const messageToSend = {
        ...message,
        [MessageWaiter.#REQ_ID_KEY]: id,
      };

      this.#resolvers.set(id, { resolve, reject });
      this.#listenerPort.postMessage(messageToSend, transferrables ?? []);
    });
  }

  #getAndBumpId() {
    return `${this.#idPrefix}_${this.#id++}`;
  }
}
