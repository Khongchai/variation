/* eslint-disable @typescript-eslint/no-explicit-any */
/* eslint-disable @typescript-eslint/ban-ts-comment */
import { LossGenMode } from "../codec-orchestrator/audio-codec-pipeline/opusCodecWorker/loss-generator";
import { CPointer, WasmRuntimeMethods } from "../types";

export type OpusFrameMs = 10 | 20 | 40 | 60 | 120;

export const OPUS_FRAME_MS_OPTIONS: OpusFrameMs[] = [10, 20, 40, 60, 120];

export const OPUS_DEFAULT_FRAME_MS: OpusFrameMs = 20;

/**
libopus internally limit the size to 1276 * 6 anyway so we'll just use that value.

```c
    int packet_size_cap = 1276;

    // ...

    max_data_bytes = IMIN(packet_size_cap*6, out_data_bytes);
```
 */
export const PACKET_MAX_SIZE = 1276 * 6;

export const OPUS_AUTO = -1000;

export const OPUS_DEFAULT_BITRATE_BPS = 192_000;

export type OpusBitrateMode = "cbr" | "cvbr" | "vbr";

export type OpusRecoveryMode = "PLC" | "FEC";

export type OpusForceChannels = typeof OPUS_AUTO | 1 | 2;

export enum OpusBandwidth {
  NARROWBAND = 1101,
  MEDIUMBAND = 1102,
  WIDEBAND = 1103,
  SUPERWIDEBAND = 1104,
  FULLBAND = 1105,
}

export enum OpusSignal {
  AUTO = -1000,
  VOICE = 3001,
  MUSIC = 3002,
}

export type OpusOptions = {
  sampleRate: number;
  numChannels: number;
  application: OpusApplication;
  bitrateBps: number;
  bitrateMode: OpusBitrateMode;
  complexity: number;
  maxBandwidth: OpusBandwidth;
  signal: OpusSignal;
  forceChannels: OpusForceChannels;
  frameMs: OpusFrameMs;
  loss: {
    generation: {
      genMode: LossGenMode;
      // the loss ratio. I'm too lazy to change the name now.
      // this * 100 goes hand-in-hand with the expectedLossPercent property
      ratio: number;
    };
    recovery: {
      expectedLossPercent: number;
      recoveryMode: OpusRecoveryMode;
    };
  };
};

export const OpusOptions = {
  /**
   * an `ok` option.
   */
  ok(sampleRate: number, numChannels: number): OpusOptions {
    return {
      sampleRate,
      numChannels,
      application: OpusApplication.OPUS_APPLICATION_AUDIO,
      bitrateBps: OPUS_DEFAULT_BITRATE_BPS,
      bitrateMode: "cvbr",
      complexity: 9,
      maxBandwidth: OpusBandwidth.FULLBAND,
      signal: OpusSignal.AUTO,
      forceChannels: OPUS_AUTO,
      frameMs: OPUS_DEFAULT_FRAME_MS,
      loss: {
        generation: { genMode: "none", ratio: 0 },
        recovery: { expectedLossPercent: 0, recoveryMode: "PLC" },
      },
    };
  },
  calculateFrameSize(sampleRate: number, frameMs: OpusFrameMs) {
    return Math.round(sampleRate * (frameMs / 1000));
  },
};

export enum OpusApplication {
  OPUS_APPLICATION_VOIP = 2048,
  /** Best for broadcast/high-fidelity application where the decoded audio should be as close as possible to the input
   * @hideinitializer */
  OPUS_APPLICATION_AUDIO = 2049,
  /** Only use when lowest-achievable latency is what matters most. Voice-optimized modes cannot be used.
   * @hideinitializer */
  OPUS_APPLICATION_RESTRICTED_LOWDELAY = 2051,
  /** Experts only: forces SILK encoding; don't allocate CELT state at all. Disables OPUS_SET_APPLICATION. */
  OPUS_APPLICATION_RESTRICTED_SILK = 2052,
  /** Experts only: forces CELT encoding; don't allocate SILK state at all. Disables OPUS_SET_APPLICATION. */
  OPUS_APPLICATION_RESTRICTED_CELT = 2053,
}

/** Argument values for OPUS_SET_EXPERT_FRAME_DURATION_REQUEST. */
export enum OpusFramesize {
  /** Select frame size from the argument (default) */
  OPUS_FRAMESIZE_ARG = 5000,
  OPUS_FRAMESIZE_2_5_MS = 5001,
  OPUS_FRAMESIZE_5_MS = 5002,
  OPUS_FRAMESIZE_10_MS = 5003,
  OPUS_FRAMESIZE_20_MS = 5004,
  OPUS_FRAMESIZE_40_MS = 5005,
  OPUS_FRAMESIZE_60_MS = 5006,
  OPUS_FRAMESIZE_80_MS = 5007,
  OPUS_FRAMESIZE_100_MS = 5008,
  OPUS_FRAMESIZE_120_MS = 5009,
}

export function opusFramesizeFromMs(ms: number): OpusFramesize {
  switch (ms) {
    case 2.5:
      return OpusFramesize.OPUS_FRAMESIZE_2_5_MS;
    case 5:
      return OpusFramesize.OPUS_FRAMESIZE_5_MS;
    case 10:
      return OpusFramesize.OPUS_FRAMESIZE_10_MS;
    case 20:
      return OpusFramesize.OPUS_FRAMESIZE_20_MS;
    case 40:
      return OpusFramesize.OPUS_FRAMESIZE_40_MS;
    case 60:
      return OpusFramesize.OPUS_FRAMESIZE_60_MS;
    case 80:
      return OpusFramesize.OPUS_FRAMESIZE_80_MS;
    case 100:
      return OpusFramesize.OPUS_FRAMESIZE_100_MS;
    case 120:
      return OpusFramesize.OPUS_FRAMESIZE_120_MS;
    default:
      throw new Error(`No opus frame size for ${ms}ms`);
  }
}

export type OpusModule = WasmRuntimeMethods & {
  // OpusEncoder *opus_encoder_create(opus_int32 Fs, int channels, int application, int *error)
  _opus_encoder_create(
    samplingRate: number,
    channels: number,
    application: OpusApplication,
    /** out-param: pointer to an int that receives an {@link OPUS_ERROR}. */
    error: CPointer,
  ): CPointer;
  _opus_encoder_destroy(opus: CPointer): void;
  // opus_int32 opus_encode(OpusEncoder *st, const opus_int16 *pcm, int frame_size,
  //                        unsigned char *data, opus_int32 max_data_bytes)
  /**
   * @param frameSize number of samples *per channel* in `pcm`.
   * @returns number of bytes written to `data` on success, or a negative {@link OPUS_ERROR}.
   */
  _opus_encode_float(
    opus: CPointer,
    pcm: CPointer,
    frameSize: number,
    data: CPointer,
    maxDataBytes: number,
  ): number;

  _opus_encoder_ctl(opus: CPointer, ...args: number[]): void;

  _variation_opus_encoder_get_int(opus: CPointer, request: number): number;
  _variation_opus_encoder_set_int(
    opus: CPointer,
    request: number,
    value: number,
  ): number;
  _variation_opus_encoder_get_lookahead(opus: CPointer): number;

  // OpusDecoder *opus_decoder_create(opus_int32 Fs, int channels, int *error)
  _opus_decoder_create(
    samplingRate: number,
    channels: number,
    /** out-param: pointer to an int that receives an {@link OPUS_ERROR}. */
    error: CPointer,
  ): CPointer;
  /**
  int opus_decode_float(OpusDecoder *st, const unsigned char *data,
      opus_int32 len, opus_val16 *pcm, int frame_size, int decode_fec)
   */
  _opus_decode_float(
    opus: CPointer,
    data: CPointer,
    packetLength: number,
    pcm: CPointer,
    frameSize: number,
    decodeFec: number,
  ): CPointer;
  _opus_decoder_destroy(opus: CPointer): void;
  _opus_packet_has_lbrr(data: CPointer, len: number): number;
  // int opus_decode(OpusDecoder *st, const unsigned char *data, opus_int32 len,
  //                 opus_int16 *pcm, int frame_size, int decode_fec)
  /**
   * @param frameSize capacity of `pcm` in samples *per channel*.
   * @param decodeFec 1 to attempt in-band forward error correction, 0 otherwise.
   * @returns number of decoded samples per channel on success, or a negative {@link OPUS_ERROR}.
   */
  _opus_decode(
    opus: CPointer,
    data: CPointer,
    len: number,
    pcm: CPointer,
    frameSize: number,
    decodeFec: number,
  ): number;
};

export const OpusModule = {
  validate(obj: any): obj is OpusModule {
    if (typeof obj !== "object") return false;
    const expectedKeys: string[] = Object.keys({
      // all keys are present on initialization.
      // values don't matter. Did this so we can use typescript's Record<...> to ensure
      HEAP16: 0,
      HEAPF32: 0,
      HEAPU8: 0,
      HEAP32: 0,
      _free: 0,
      _malloc: 0,
      _opus_decode: 0,
      _opus_decoder_create: 0,
      _opus_decoder_destroy: 0,
      _opus_encoder_create: 0,
      _opus_encoder_destroy: 0,
      _opus_encoder_ctl: 0,
      _variation_opus_encoder_get_int: 0,
      _variation_opus_encoder_set_int: 0,
      _variation_opus_encoder_get_lookahead: 0,
      _opus_encode_float: 0,
      _opus_decode_float: 0,
      _opus_packet_has_lbrr: 0,
    } satisfies Record<keyof OpusModule, 0>);
    const objKeys = Object.keys(obj);
    for (const expected of expectedKeys) {
      if (!objKeys.includes(expected)) {
        console.error(`method ${expected} is missing`);
        return false;
      }
    }
    return true;
  },
};

export class InitializationFailed extends Error {}
