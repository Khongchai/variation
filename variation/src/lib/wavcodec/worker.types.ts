import { WavOptions } from "./types";

export type WavCodecWorkerRequest =
  | ({ type: "init" } & WavOptions)
  | { type: "encode"; channels: Float32Array[] }
  | { type: "decode"; data: Uint8Array }
  | { type: "free" };

export type WavCodecWorkerResponse =
  | { type: "init" }
  | { type: "encode"; data: Uint8Array }
  | { type: "decode"; decodedData: Float32Array[] }
  | { type: "free" };

export type WavCodecOperationType = WavCodecWorkerRequest["type"] &
  WavCodecWorkerResponse["type"];
