import { OpusOptions } from "./types";

export type OpusCodecWorkerRequest =
  | ({
      type: "init";
    } & OpusOptions)
  | {
      type: "encode";
      channels: Float32Array[];
    }
  | {
      type: "flushEncoder";
    }
  | {
      type: "lookahead";
    }
  | {
      type: "decode";
      // Pass nothing to drop this packet
      data?: Uint8Array;
    }
  | {
      type: "free";
    };

export type OpusCodecWorkerResponse =
  | {
      type: "init";
    }
  | {
      type: "encode";
      data: Uint8Array;
    }
  | {
      type: "flushEncoder";
      data: Uint8Array;
    }
  | {
      type: "lookahead";
      lookahead: number;
    }
  | {
      type: "decode";
      decodedData: Float32Array[];
    }
  | {
      type: "free";
    };

export type OpusCodecOperationType = OpusCodecWorkerRequest["type"] &
  OpusCodecWorkerResponse["type"];
