import { MessageWaiter } from "@/lib/message-waiter";
import { Queue } from "@/lib/queue";
import { LameOptions } from "./encoder";
import {
  Mp3CodecOperationType,
  Mp3CodecWorkerRequest,
  Mp3CodecWorkerResponse,
} from "./worker.types";

export type Mp3CodecWorker = Awaited<ReturnType<typeof createMp3CodecWorker>>;

const url = new URL("./worker.ts", import.meta.url);
export async function createMp3CodecWorker(options: LameOptions) {
  const worker = new Worker(url);
  const waiter = new MessageWaiter(worker, "mp3", 0);
  const queue = new Queue();

  const req = <T extends Mp3CodecOperationType>(
    type: T,
    body: Omit<Extract<Mp3CodecWorkerRequest, { type: T }>, "type">,
    transferrables?: Transferable[],
  ) =>
    queue.add(type, () =>
      waiter.sendAndWait({ type, ...body }, transferrables),
    ) as Promise<Extract<Mp3CodecWorkerResponse, { type: T }>>;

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
    encodeInterleavedInt16: async (interleaved: Int16Array) =>
      (
        await req("encodeInterleavedInt16", { interleaved }, [
          interleaved.buffer,
        ])
      ).data,
    flushEncoder: async () => (await req("flushEncoder", {})).data,
    flushEncoderGapless: async () =>
      (await req("flushEncoderGapless", {})).data,
    encoderDelay: async () => (await req("encoderDelay", {})).encoderDelay,
    granules: async () => (await req("granules", {})).granules,
    outSampleRate: async () => (await req("outSampleRate", {})).outSampleRate,
    decode: async (mp3Data: Uint8Array) =>
      (await req("decode", { mp3Data }, [mp3Data.buffer])).decodedData,
    resetDecoder: async () => {
      await req("resetDecoder", {});
    },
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
