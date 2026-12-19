/* eslint-disable @typescript-eslint/no-explicit-any */
import { OpusOptions } from "../opuscodec/types";
import { CPointer, WasmRuntimeMethods } from "../types";

/**
 * Options for {@link OggOpusFileEncoder}.
 *
 * Unlike the raw libopus encoder, libopusenc accepts any input sample rate
 * between 8kHz and 192kHz and resamples to 48kHz internally (it vendors the
 * speex resampler), so `sampleRate` here is simply the source file's rate —
 * no snapping to a valid opus rate needed.
 */
export type OpusEncOptions = OpusOptions & {
  /** Extra OpusTags (e.g. { ARTIST: "..." }). ENCODER is added automatically. */
  comments?: Record<string, string>;
};

export const OpusEncOptions = {
  /**
   * an `ok` option.
   */
  ok(sampleRate: number, numChannels: number): OpusEncOptions {
    return OpusOptions.ok(sampleRate, numChannels);
  },
};

/**
 * Error codes returned by ope_* functions (include/opusenc.h). Values >= 0
 * are success.
 */
export enum OPE_ERROR {
  OPE_OK = 0,
  OPE_BAD_ARG = -11,
  OPE_INTERNAL_ERROR = -13,
  OPE_UNIMPLEMENTED = -15,
  OPE_ALLOC_FAIL = -17,
  OPE_CANNOT_OPEN = -30,
  OPE_TOO_LATE = -31,
  OPE_INVALID_PICTURE = -32,
  OPE_INVALID_ICON = -33,
  OPE_WRITE_FAIL = -34,
  OPE_CLOSE_FAIL = -35,
}

export type OpusEncModule = WasmRuntimeMethods & {
  // OggOpusComments *ope_comments_create(void)
  _ope_comments_create(): CPointer;
  // int ope_comments_add(OggOpusComments *comments, const char *tag, const char *val)
  /** `tag` and `val` are NUL-terminated UTF-8 strings on the wasm heap. */
  _ope_comments_add(comments: CPointer, tag: CPointer, val: CPointer): number;
  _ope_comments_destroy(comments: CPointer): void;

  // OggOpusEnc *ope_encoder_create_pull(OggOpusComments *comments, opus_int32 rate,
  //                                     int channels, int family, int *error)
  _ope_encoder_create_pull(
    comments: CPointer,
    rate: number,
    channels: number,
    family: number,
    /** out-param: pointer to an int that receives an {@link OPE_ERROR}. */
    error: CPointer,
  ): CPointer;
  // int ope_encoder_write_float(OggOpusEnc *enc, const float *pcm, int samples_per_channel)
  /** `pcm` is interleaved. Any samplesPerChannel — libopusenc re-frames internally. */
  _ope_encoder_write_float(
    enc: CPointer,
    pcm: CPointer,
    samplesPerChannel: number,
  ): number;
  // int ope_encoder_get_page(OggOpusEnc *enc, unsigned char **page, opus_int32 *len, int flush)
  /** @returns 1 if a page was available, 0 otherwise. */
  _ope_encoder_get_page(
    enc: CPointer,
    /** out-param: receives a pointer to the page bytes (owned by the encoder). */
    page: CPointer,
    /** out-param: receives the page's byte length. */
    len: CPointer,
    flush: number,
  ): number;
  _ope_encoder_drain(enc: CPointer): number;
  _ope_encoder_destroy(enc: CPointer): void;
  // const char *ope_strerror(int error)
  _ope_strerror(error: number): CPointer;

  _variation_ope_encoder_ctl_set_int(
    enc: CPointer,
    request: number,
    value: number,
  ): number;
  _variation_ope_encoder_ctl_get_int(enc: CPointer, request: number): number;
};

export const OpusEncModule = {
  validate(obj: any): obj is OpusEncModule {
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
      _ope_comments_create: 0,
      _ope_comments_add: 0,
      _ope_comments_destroy: 0,
      _ope_encoder_create_pull: 0,
      _ope_encoder_write_float: 0,
      _ope_encoder_get_page: 0,
      _ope_encoder_drain: 0,
      _ope_encoder_destroy: 0,
      _ope_strerror: 0,
      _variation_ope_encoder_ctl_set_int: 0,
      _variation_ope_encoder_ctl_get_int: 0,
    } satisfies Record<keyof OpusEncModule, 0>);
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

export class OpusEncError extends Error {
  public constructor(
    what: string,
    public readonly code: number,
    strerror: string,
  ) {
    super(`${what}: ${strerror} (${code})`);
  }
}
