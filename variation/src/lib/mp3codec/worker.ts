/// <reference lib="webworker" />

import { WithRequestId } from "@/lib/message-waiter";
import { createEncoderAndDecoder } from "./create";
import { Mp3Decoder } from "./decoder";
import { Mp3Encoder } from "./encoder";
import { Mp3CodecWorkerRequest, Mp3CodecWorkerResponse } from "./worker.types";

let encoder: Mp3Encoder | null = null;
let decoder: Mp3Decoder | null = null;

function respond(
  response: WithRequestId<Mp3CodecWorkerResponse>,
  transfer?: Transferable[],
) {
  postMessage(response, transfer ?? []);
}

self.onmessage = async (
  e: MessageEvent<WithRequestId<Mp3CodecWorkerRequest>>,
) => {
  const { data } = e;
  const __requestId = data.__requestId;

  if (data.type === "init") {
    const created = await createEncoderAndDecoder(data);
    encoder = created.encoder;
    decoder = created.decoder;
    respond({ type: "init", __requestId });
    return;
  }

  if (!encoder || !decoder) {
    console.error("Mp3 codec worker not initialized");
    return;
  }

  switch (data.type) {
    case "encode": {
      const out = encoder.encode(data.channels);
      respond({ type: "encode", data: out, __requestId }, [out.buffer]);
      return;
    }
    case "encodeInterleavedInt16": {
      const out = encoder.encodeInterleavedInt16(data.interleaved);
      respond({ type: "encodeInterleavedInt16", data: out, __requestId }, [
        out.buffer,
      ]);
      return;
    }
    case "flushEncoder": {
      const out = encoder.flush();
      respond({ type: "flushEncoder", data: out, __requestId }, [out.buffer]);
      return;
    }
    case "flushEncoderGapless": {
      const out = encoder.flushGapless();
      respond({ type: "flushEncoderGapless", data: out, __requestId }, [
        out.buffer,
      ]);
      return;
    }
    case "encoderDelay": {
      respond({
        type: "encoderDelay",
        encoderDelay: encoder.encoderDelay,
        __requestId,
      });
      return;
    }
    case "granules": {
      respond({
        type: "granules",
        granules: encoder.granules,
        __requestId,
      });
      return;
    }
    case "outSampleRate": {
      respond({
        type: "outSampleRate",
        outSampleRate: encoder.outSampleRate,
        __requestId,
      });
      return;
    }
    case "decode": {
      const decodedData = decoder.decode(data.mp3Data);
      respond(
        { type: "decode", decodedData, __requestId },
        decodedData.channelData.map((x) => x.buffer),
      );
      return;
    }
    case "resetDecoder": {
      await decoder.reset();
      respond({ type: "resetDecoder", __requestId });
      return;
    }
    case "free": {
      encoder.free();
      decoder.free();
      encoder = null;
      decoder = null;
      respond({ type: "free", __requestId });
      return;
    }
    default: {
      console.error("Unrecognized message shape: " + JSON.stringify(data));
    }
  }
};
