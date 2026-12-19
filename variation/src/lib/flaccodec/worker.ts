/// <reference lib="webworker" />

import { WithRequestId } from "@/lib/message-waiter";
import { FlacEncoder } from "./encoder";
import {
  FlacEncoderWorkerRequest,
  FlacEncoderWorkerResponse,
} from "./worker.types";

let encoder: FlacEncoder | null = null;

function respond(
  response: WithRequestId<FlacEncoderWorkerResponse>,
  transfer: Transferable[] = [],
) {
  postMessage(response, transfer);
}

self.onmessage = async (
  e: MessageEvent<WithRequestId<FlacEncoderWorkerRequest>>,
) => {
  const { data } = e;
  const __requestId = data.__requestId;

  if (data.type === "init") {
    encoder = await FlacEncoder.create(data);
    respond({ type: "init", headerBytes: encoder.headerBytes, __requestId });
    return;
  }

  if (!encoder) {
    console.error("FLAC encoder worker not initialized");
    return;
  }

  switch (data.type) {
    case "encode": {
      const out = encoder.encode(data.channels);
      respond({ type: "encode", data: out, __requestId }, [out.buffer]);
      return;
    }
    case "finish": {
      const { data: tail, header } = encoder.finish();
      encoder.free();
      encoder = null;
      respond({ type: "finish", data: tail, header, __requestId }, [
        tail.buffer,
        header.buffer,
      ]);
      return;
    }
    default: {
      console.error("Unrecognized message shape: " + JSON.stringify(data));
    }
  }
};
