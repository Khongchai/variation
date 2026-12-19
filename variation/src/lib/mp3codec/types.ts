import { CPointer, WasmRuntimeMethods } from "../types";

/* eslint-disable @typescript-eslint/no-explicit-any */
export enum LameMode {
  STEREO = 0,
  JOINT_STEREO,
  DUAL_CHANNEL /* LAME doesn't supports this! */,
  MONO,
  NOT_SET,
  MAX_INDICATOR /* Don't use this! It's used for sanity checks. */,
}

/**
 * Bitrate strategy — the `vbr_mode` value passed to `lame_set_VBR`. LAME defines
 * more modes (vbr_rh, vbr_mt …) but only these three are useful for A/B-ing
 * quality vs file size, and they're the only ones reachable without the extra
 * VBR setters (lame_set_VBR_quality / _mean_bitrate_kbps) which this wasm build
 * does NOT export.
 */
export enum VbrMode {
  /** vbr_off — constant bitrate. `bitRate` is exact; most predictable file size. */
  OFF = 0,
  /** vbr_abr — average bitrate. `bitRate` is the *target mean*; per-frame bitrate
   *  varies to hit it, so the file lands near (not exactly at) the target size. */
  ABR = 3,
  /** vbr_mtrh — true quality-targeted VBR. `bitRate` is ignored and the V-level is
   *  fixed at LAME's default (~V4) because `lame_set_VBR_quality` isn't exported. */
  ON = 4,
}

export type LameModule = WasmRuntimeMethods & {
  _lame_init(): CPointer;
  _lame_set_num_channels(lameGlobalFlag: CPointer, chan: number): void;
  _lame_set_VBR(lameGlobalFlag: CPointer, mode: VbrMode): void;
  _lame_set_in_samplerate(lameGlobalFlag: CPointer, sampleRate: number): void;
  _lame_set_out_samplerate(lameGlobalFlag: CPointer, sampleRate: number): void;
  _lame_set_brate(lameGlobalFlag: CPointer, bitrate: number): void;
  _lame_set_mode(lameGlobalFlag: CPointer, mode: LameMode): void;
  /*
   * Internal algorithm selection.
   * True quality is determined by the bitrate but this variable will effect
   * quality by selecting expensive or cheap algorithms.
   * quality=0..9.  0=best (very slow).  9=worst.
   * recommended:  3     near-best quality, not too slow
   *               5     good quality, fast
   *               7     ok quality, really fast
   */
  _lame_set_quality(lameGlobalFlag: CPointer, quality: number): void;
  /**
   * VBR quality, 0..9 (fractional allowed, e.g. 2.5). 0 = best/largest, 9 = worst/smallest.
   * This is the "V" level. Only affects {@link VbrMode.ON} (vbr_mtrh); ignored for CBR/ABR.
   */
  _lame_set_VBR_quality(lameGlobalFlag: CPointer, quality: number): void;
  /**
   * Lowpass cutoff in Hz: frequencies above this are discarded before encoding.
   * 0 = let LAME pick based on bitrate; -1 = disable lowpass entirely.
   * Lowering it shrinks VBR files and frees bits for the audible range in CBR.
   */
  _lame_set_lowpassfreq(lameGlobalFlag: CPointer, freq: number): void;
  /**
   * Highpass cutoff in Hz: frequencies below this are discarded (kills rumble/sub-bass).
   * 0 = let LAME decide; -1 = disabled. Mirror of {@link LameModule._lame_set_lowpassfreq}.
   */
  _lame_set_highpassfreq(lameGlobalFlag: CPointer, freq: number): void;
  /** Lower bound for VBR/ABR, in kbps. 0 = unbounded. Only meaningful when VBR is active. */
  _lame_set_VBR_min_bitrate_kbps(lameGlobalFlag: CPointer, kbps: number): void;
  /** Upper bound for VBR/ABR, in kbps. 0 = unbounded. Only meaningful when VBR is active. */
  _lame_set_VBR_max_bitrate_kbps(lameGlobalFlag: CPointer, kbps: number): void;
  /**
   * Target *mean* bitrate for {@link VbrMode.ABR}, in kbps. This — not `lame_set_brate` —
   * is what ABR actually steers toward; ignored under CBR and true VBR.
   */
  _lame_set_VBR_mean_bitrate_kbps(lameGlobalFlag: CPointer, kbps: number): void;
  /**
   * Disable the bit reservoir (frames borrowing unused bits from earlier frames).
   * 1 = off → constant per-frame size, slightly worse on transients; 0 = on (default).
   */
  _lame_set_disable_reservoir(lameGlobalFlag: CPointer, disable: number): void;
  _lame_encode_buffer_interleaved_ieee_float(
    lameGlobalFlag: number,
    pcm: CPointer,
    numSamples: number,
    mp3buf: number,
    mp3BufSize: number,
  ): number;
  _lame_encode_buffer_ieee_float(
    lameGlobalFlag: number,
    pcmLeft: CPointer,
    pcmRight: CPointer,
    numSamples: number,
    mp3buf: number,
    mp3BufSize: number,
  ): number;
  _lame_encode_buffer_interleaved(
    lameGlobalFlag: number,
    pcm: CPointer,
    numSamplesPerChannel: number,
    mp3buf: number,
    mp3BufSize: number,
  ): number;
  _lame_init_params(lameGlobalFlag: CPointer): 1 | 0;
  _lame_get_encoder_delay(lameGlobalFlag: CPointer): number;
  _lame_get_encoder_padding(lameGlobalFlag: CPointer): number;
  _lame_get_framesize(lameGlobalFlag: CPointer): number;
  _lame_get_out_samplerate(lameGlobalFlag: CPointer): number;
  _lame_close(lameGlobalFlag: CPointer): void;
  _lame_encode_flush(
    lame_global_flags: CPointer,
    mp3buffer: CPointer,
    mp3buffer_size: number,
  ): CPointer;
  _lame_encode_flush_nogap(
    lame_global_flags: CPointer,
    mp3buffer: CPointer,
    mp3buffer_size: number,
  ): CPointer;
};

export const LameModule = {
  validate(obj: any): obj is LameModule {
    if (typeof obj !== "object") return false;
    const expectedKeys: string[] = Object.keys({
      // all keys are present on initialization.
      // values don't matter. Did this so we can use typescript's Record<...> to ensure
      HEAP16: 0,
      HEAPF32: 0,
      HEAPU8: 0,
      _free: 0,
      _lame_close: 0,
      _lame_encode_buffer_ieee_float: 0,
      _lame_encode_buffer_interleaved: 0,
      _lame_encode_buffer_interleaved_ieee_float: 0,
      _lame_encode_flush: 0,
      _lame_init: 0,
      _lame_init_params: 0,
      _lame_get_encoder_delay: 0,
      _lame_get_encoder_padding: 0,
      _lame_get_framesize: 0,
      _lame_get_out_samplerate: 0,
      _lame_set_brate: 0,
      _lame_set_in_samplerate: 0,
      _lame_set_out_samplerate: 0,
      _lame_set_mode: 0,
      _lame_set_num_channels: 0,
      _lame_set_quality: 0,
      _lame_set_VBR_quality: 0,
      _lame_set_lowpassfreq: 0,
      _lame_set_highpassfreq: 0,
      _lame_set_VBR_min_bitrate_kbps: 0,
      _lame_set_VBR_max_bitrate_kbps: 0,
      _lame_set_VBR_mean_bitrate_kbps: 0,
      _lame_set_disable_reservoir: 0,
      _malloc: 0,
      _lame_encode_flush_nogap: 0,
      _lame_set_VBR: 0,
      HEAP32: 0,
    } satisfies Record<keyof LameModule, 0>);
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
