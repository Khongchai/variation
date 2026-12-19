/// <reference lib="webworker" />

import { WithRequestId } from "@/lib/message-waiter";
import { createFileEncoder } from "./create";
import { OggOpusFileEncoder } from "./encoder";
import { OpusEncWorkerRequest, OpusEncWorkerResponse } from "./worker.types";

let encoder: OggOpusFileEncoder | null = null;

function respond(
  response: WithRequestId<OpusEncWorkerResponse>,
  transfer?: Transferable[],
) {
  postMessage(response, transfer ?? []);
}

self.onmessage = async (
  e: MessageEvent<WithRequestId<OpusEncWorkerRequest>>,
) => {
  const { data } = e;
  const __requestId = data.__requestId;

  if (data.type === "init") {
    encoder = await createFileEncoder(data);
    respond({ type: "init", __requestId });
    return;
  }

  if (!encoder) {
    console.error("OpusEnc worker not initialized");
    return;
  }

  switch (data.type) {
    case "encode": {
      const out = encoder.encode(data.channels);
      respond({ type: "encode", data: out, __requestId }, [out.buffer]);
      return;
    }
    case "finish": {
      const out = encoder.finish();
      respond({ type: "finish", data: out, __requestId }, [out.buffer]);
      return;
    }
    case "free": {
      encoder.free();
      encoder = null;
      respond({ type: "free", __requestId });
      return;
    }
    default: {
      console.error("Unrecognized message shape: " + JSON.stringify(data));
    }
  }
};
