/* eslint-disable @typescript-eslint/no-explicit-any */
import { CPointer, WasmRuntimeMethods } from "../types";

export type FlacModule = Pick<
  WasmRuntimeMethods,
  "_malloc" | "_free" | "HEAPU8" | "HEAP32" | "HEAPF32"
> & {
  _variation_flac_convert(): number;
  _variation_flac_encoder_create(
    sampleRate: number,
    channels: number,
    bitsPerSample: number,
    compressionLevel: number,
  ): CPointer;
  _variation_flac_encoder_destroy(encoder: CPointer): void;
  _variation_flac_encoder_encode(
    encoder: CPointer,
    interleaved: CPointer,
    frames: number,
  ): number;
  _variation_flac_encoder_finish(encoder: CPointer): number;
  _variation_flac_encoder_header(encoder: CPointer): CPointer;
  _variation_flac_encoder_header_length(encoder: CPointer): number;
  _variation_flac_encoder_output(encoder: CPointer): CPointer;
  _variation_flac_encoder_output_length(encoder: CPointer): number;
  _variation_flac_encoder_clear_output(encoder: CPointer): void;
  flacPullInput?: (buffer: CPointer, length: number) => number;
  flacPushOutput?: (
    planar: CPointer,
    frames: number,
    channels: number,
    sampleRate: number,
    bitsPerSample: number,
  ) => void;
};

type FlacModuleExports = Exclude<
  keyof FlacModule,
  "flacPullInput" | "flacPushOutput"
>;

export const FlacModule = {
  validate(obj: any): obj is FlacModule {
    if (typeof obj !== "object" || obj === null) return false;
    const expectedKeys = Object.keys({
      HEAPU8: 0,
      HEAP32: 0,
      HEAPF32: 0,
      _malloc: 0,
      _free: 0,
      _variation_flac_convert: 0,
      _variation_flac_encoder_create: 0,
      _variation_flac_encoder_destroy: 0,
      _variation_flac_encoder_encode: 0,
      _variation_flac_encoder_finish: 0,
      _variation_flac_encoder_header: 0,
      _variation_flac_encoder_header_length: 0,
      _variation_flac_encoder_output: 0,
      _variation_flac_encoder_output_length: 0,
      _variation_flac_encoder_clear_output: 0,
    } satisfies Record<FlacModuleExports, 0>);
    return expectedKeys.every((key) => key in obj);
  },
};
