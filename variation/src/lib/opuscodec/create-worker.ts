import { MessageWaiter } from "@/lib/message-waiter";
import { Queue } from "@/lib/queue";
import { OpusOptions } from "./types";
import {
  OpusCodecOperationType,
  OpusCodecWorkerRequest,
  OpusCodecWorkerResponse,
} from "./worker.types";

export type OpusCodecWorker = Awaited<ReturnType<typeof createOpusCodecWorker>>;

const url = new URL("./worker.ts", import.meta.url);
export async function createOpusCodecWorker(options: OpusOptions) {
  const worker = new Worker(url);
  const waiter = new MessageWaiter(worker, "opus", 0);
  const queue = new Queue();

  const req = <T extends OpusCodecOperationType>(
    type: T,
    body: Omit<Extract<OpusCodecWorkerRequest, { type: T }>, "type">,
    transferrables?: Transferable[],
  ) =>
    queue.add(type, () =>
      waiter.sendAndWait({ type, ...body }, transferrables),
    ) as Promise<Extract<OpusCodecWorkerResponse, { type: T }>>;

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
    flushEncoder: async () => (await req("flushEncoder", {})).data,
    lookahead: async () => (await req("lookahead", {})).lookahead,
    decode: async (data?: Uint8Array) =>
      (await req("decode", { data }, data ? [data.buffer] : [])).decodedData,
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
