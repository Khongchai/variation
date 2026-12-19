/* eslint-disable @typescript-eslint/no-explicit-any */
export type Port<P, O extends { type: string }> = {
  postMessage(message: P, transfer?: Transferable[]): void;
  onmessage?: ((e: { data: O }) => any) | null;
  addEventListener(t: "message", listener: (e: { data: O }) => any): void;
  removeEventListener(t: "message", listener: (e: { data: O }) => any): void;
};

export type CPointer = number;
export type WasmRuntimeMethods = {
  _malloc(bytes: number): CPointer;
  _free(pointer: CPointer): void;
  HEAP16: Int16Array;
  HEAPF32: Float32Array;
  HEAPU8: Uint8Array;
  HEAP32: Int32Array;
};

// null pointer in c is just 0
export const CNULL = 0;
