/// <reference lib="webworker" />

import { WithRequestId } from "@/lib/message-waiter";
import { createEncoderAndDecoder } from "./create";
import { OpusDecoder } from "./decoder";
import { OpusEncoder } from "./encoder";
import {
  OpusCodecWorkerRequest,
  OpusCodecWorkerResponse,
} from "./worker.types";

let encoder: OpusEncoder | null = null;
let decoder: OpusDecoder | null = null;

function respond(
  response: WithRequestId<OpusCodecWorkerResponse>,
  transfer?: Transferable[],
) {
  postMessage(response, transfer ?? []);
}

self.onmessage = async (
  e: MessageEvent<WithRequestId<OpusCodecWorkerRequest>>,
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
    console.error("Opus codec worker not initialized");
    return;
  }

  switch (data.type) {
    case "encode": {
      try {
        const out =
          data.channels.length === 0
            ? new Uint8Array()
            : encoder.encode(data.channels);
        respond({ type: "encode", data: out, __requestId }, [out.buffer]);
      } catch (err) {
        console.error(`Error while trying to encode: ${err}`);
        const out = new Uint8Array();
        respond({ type: "encode", data: out, __requestId }, [out.buffer]);
      }
      return;
    }
    case "flushEncoder": {
      const out = encoder.flush();
      respond({ type: "flushEncoder", data: out, __requestId }, [out.buffer]);
      return;
    }
    case "lookahead": {
      respond({ type: "lookahead", lookahead: encoder.lookahead, __requestId });
      return;
    }
    case "decode": {
      const decodedData = decoder.decode(data.data);
      respond(
        { type: "decode", decodedData, __requestId },
        decodedData.map((x) => x.buffer),
      );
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
