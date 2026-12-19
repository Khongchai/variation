import { MessageWaiter } from "@/lib/message-waiter";
import { Queue } from "@/lib/queue";
import { FlacOptions } from "./options";
import {
  FlacEncoderOperationType,
  FlacEncoderWorkerRequest,
  FlacEncoderWorkerResponse,
} from "./worker.types";

export type FlacEncoderWorker = Awaited<
  ReturnType<typeof createFlacEncoderWorker>
>;

const url = new URL("./worker.ts", import.meta.url);
export async function createFlacEncoderWorker(options: FlacOptions) {
  const worker = new Worker(url);
  const waiter = new MessageWaiter(worker, "flac", 0);
  const queue = new Queue();

  const req = <T extends FlacEncoderOperationType>(
    type: T,
    body: Omit<Extract<FlacEncoderWorkerRequest, { type: T }>, "type">,
    transferrables?: Transferable[],
  ) =>
    queue.add(type, () =>
      waiter.sendAndWait({ type, ...body }, transferrables),
    ) as Promise<Extract<FlacEncoderWorkerResponse, { type: T }>>;

  const { headerBytes } = await req("init", options);

  return {
    headerBytes,
    encode: async (channels: Float32Array[]) =>
      (
        await req(
          "encode",
          { channels },
          channels.map((c) => c.buffer),
        )
      ).data,
    finish: async () => {
      const { data, header } = await req("finish", {});
      return { data, header };
    },
    terminate: () =>
      queue.add("terminate", async () => {
        worker.terminate();
        waiter.dispose();
      }),
  };
}
