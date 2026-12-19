import { MessageWaiter } from "@/lib/message-waiter";
import { Queue } from "@/lib/queue";
import { WavOptions } from "./types";
import {
  WavCodecOperationType,
  WavCodecWorkerRequest,
  WavCodecWorkerResponse,
} from "./worker.types";

export type WavCodecWorker = Awaited<ReturnType<typeof createWavCodecWorker>>;

const url = new URL("./worker.ts", import.meta.url);
export async function createWavCodecWorker(options: WavOptions) {
  const worker = new Worker(url);
  const waiter = new MessageWaiter(worker, "wav", 0);
  const queue = new Queue();

  const req = <T extends WavCodecOperationType>(
    type: T,
    body: Omit<Extract<WavCodecWorkerRequest, { type: T }>, "type">,
    transferrables?: Transferable[],
  ) =>
    queue.add(type, () =>
      waiter.sendAndWait({ type, ...body }, transferrables),
    ) as Promise<Extract<WavCodecWorkerResponse, { type: T }>>;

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
    decode: async (data: Uint8Array) =>
      (await req("decode", { data }, [data.buffer])).decodedData,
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
