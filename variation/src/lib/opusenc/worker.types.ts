import { OpusEncOptions } from "./types";

export type OpusEncWorkerRequest =
  | ({
      type: "init";
    } & OpusEncOptions)
  | {
      type: "encode";
      channels: Float32Array[];
    }
  | {
      type: "finish";
    }
  | {
      type: "free";
    };

export type OpusEncWorkerResponse =
  | {
      type: "init";
    }
  | {
      type: "encode";
      data: Uint8Array;
    }
  | {
      type: "finish";
      data: Uint8Array;
    }
  | {
      type: "free";
    };

export type OpusEncOperationType = OpusEncWorkerRequest["type"] &
  OpusEncWorkerResponse["type"];
