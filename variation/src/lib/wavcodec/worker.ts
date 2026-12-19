/// <reference lib="webworker" />

import { WithRequestId } from "@/lib/message-waiter";
import { WavDecoder } from "./decoder";
import { WavEncoder } from "./encoder";
import { WavCodecWorkerRequest, WavCodecWorkerResponse } from "./worker.types";

let encoder: WavEncoder | null = null;
let decoder: WavDecoder | null = null;

function respond(
  response: WithRequestId<WavCodecWorkerResponse>,
  transfer?: Transferable[],
) {
  postMessage(response, transfer ?? []);
}

self.onmessage = (e: MessageEvent<WithRequestId<WavCodecWorkerRequest>>) => {
  const { data } = e;
  const __requestId = data.__requestId;

  if (data.type === "init") {
    encoder = new WavEncoder(data);
    decoder = new WavDecoder(data);
    respond({ type: "init", __requestId });
    return;
  }

  if (!encoder || !decoder) {
    console.error("Wav codec worker not initialized");
    return;
  }

  switch (data.type) {
    case "encode": {
      const out = encoder.encode(data.channels);
      respond({ type: "encode", data: out, __requestId }, [out.buffer]);
      return;
    }
    case "decode": {
      const decodedData = decoder.decode(data.data);
      respond({ type: "decode", decodedData, __requestId }, [
        ...new Set(decodedData.map((x) => x.buffer)),
      ]);
      return;
    }
    case "free": {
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
