import { MessageWaiter } from "@/lib/message-waiter";
import { Queue } from "@/lib/queue";
import { OpusEncOptions } from "./types";
import {
  OpusEncOperationType,
  OpusEncWorkerRequest,
  OpusEncWorkerResponse,
} from "./worker.types";

export type OpusEncWorker = Awaited<ReturnType<typeof createOpusEncWorker>>;

const url = new URL("./worker.ts", import.meta.url);
export async function createOpusEncWorker(options: OpusEncOptions) {
  const worker = new Worker(url);
  const waiter = new MessageWaiter(worker, "opusenc", 0);
  const queue = new Queue();

  const req = <T extends OpusEncOperationType>(
    type: T,
    body: Omit<Extract<OpusEncWorkerRequest, { type: T }>, "type">,
    transferrables?: Transferable[],
  ) =>
    queue.add(type, () =>
      waiter.sendAndWait({ type, ...body }, transferrables),
    ) as Promise<Extract<OpusEncWorkerResponse, { type: T }>>;

  await req("init", options);

  return {
    encode: async (channels: Float32Array[]) =>
      (
        await req(
          "encode",
          { channels },
          channels.map((c) => c.buffer),
        )
      ).data,
    finish: async () => (await req("finish", {})).data,
    free: async () => {
      await req("free", {});
    },
    terminate: () =>
      queue.add("terminate", async () => {
        worker.terminate();
        waiter.dispose();
      }),
  };
}
