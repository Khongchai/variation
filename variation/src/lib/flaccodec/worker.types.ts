import { FlacOptions } from "./options";

export type FlacEncoderWorkerRequest =
  | ({ type: "init" } & FlacOptions)
  | { type: "encode"; channels: Float32Array[] }
  | { type: "finish" };

export type FlacEncoderWorkerResponse =
  | { type: "init"; headerBytes: number }
  | { type: "encode"; data: Uint8Array<ArrayBuffer> }
  | {
      type: "finish";
      data: Uint8Array<ArrayBuffer>;
      header: Uint8Array<ArrayBuffer>;
    };

export type FlacEncoderOperationType = FlacEncoderWorkerRequest["type"] &
  FlacEncoderWorkerResponse["type"];
