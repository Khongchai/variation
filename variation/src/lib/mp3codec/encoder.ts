import { CPointer } from "../types";
import { InitializationFailed, LameMode, LameModule, VbrMode } from "./types";

export type LameOptions = {
  numChannels: number;
  sampleRate: number;
  /** Output mp3 sample rate. Defaults to `sampleRate` (LAME resamples internally if it differs). */
  outSampleRate?: number;
  /**
   * Bitrate in kbps. Exact for {@link VbrMode.OFF} (CBR), the target *mean* for
   * {@link VbrMode.ABR}, and ignored for {@link VbrMode.ON} (true VBR).
   */
  bitRate: number;
  /**
   * LAME `-q`: encoder algorithm quality, 0 (best, slowest) … 9 (worst, fastest).
   * At a fixed bitrate this trades CPU for quality; it does NOT change file size.
   */
  quality: number;
  /**
   * Channel coupling. {@link LameMode.JOINT_STEREO} usually gives the best
   * quality-per-byte; {@link LameMode.MONO} roughly halves the size.
   */
  mode: LameMode;
  /** Bitrate strategy: CBR / ABR / VBR. See {@link VbrMode}. */
  vbrMode: VbrMode;
  /**
   * VBR "V" level, 0..9 (fractional allowed). 0 = best/largest, 9 = worst/smallest.
   * Only affects {@link VbrMode.ON}; ignored for CBR/ABR (where `bitRate` drives size).
   */
  vbrQuality: number;
  /**
   * Lowpass cutoff in Hz. 0 = LAME auto-picks from bitrate; -1 = disabled.
   * Lower cutoff → smaller VBR files / more bits for the audible band in CBR.
   */
  lowpassFreq: number;
  /** Highpass cutoff in Hz (kills sub-bass/rumble). 0 = LAME decides; -1 = disabled. */
  highpassFreq: number;
  /** VBR/ABR lower bitrate bound in kbps; 0 = unbounded. Ignored under CBR. */
  vbrMinBitrate: number;
  /** VBR/ABR upper bitrate bound in kbps; 0 = unbounded. Ignored under CBR. */
  vbrMaxBitrate: number;
  /** Disable the bit reservoir → constant per-frame size, slightly worse on transients. */
  disableReservoir: boolean;
};

export const LameOptions = {
  /**
   * an `ok` option.
   */
  ok(sampleRate: number, numChannels: number): LameOptions {
    return {
      sampleRate: sampleRate,
      outSampleRate: sampleRate,
      bitRate: 192,
      numChannels,
      quality: 7,
      mode: LameMode.JOINT_STEREO,
      vbrMode: VbrMode.OFF,
      vbrQuality: 4,
      lowpassFreq: 0,
      highpassFreq: 0,
      vbrMinBitrate: 0,
      vbrMaxBitrate: 0,
      disableReservoir: false,
    };
  },
};

export const FLUSH_BUFF_SIZE = 7_200;

export class Mp3Encoder {
  #module: LameModule;
  #opt: LameOptions;
  #lame: {
    gfp: number;
    flushBufPtr: CPointer;
  } | null;

  /**
   * @throws {InitializationFailed}
   */
  public constructor(module: LameModule, opt: LameOptions) {
    this.#module = module;
    this.#opt = opt;
    if (this.#opt.numChannels !== 1 && this.#opt.numChannels !== 2) {
      throw new Error(`Invalid num channels: ${this.#opt.numChannels}`);
    }
    const gfp = this.#module._lame_init();
    this.#module._lame_set_num_channels(gfp, this.#opt.numChannels);
    this.#module._lame_set_in_samplerate(gfp, this.#opt.sampleRate);
    this.#module._lame_set_out_samplerate(
      gfp,
      this.#opt.outSampleRate ?? this.#opt.sampleRate,
    );
    this.#module._lame_set_brate(gfp, this.#opt.bitRate);
    this.#module._lame_set_mode(gfp, this.#opt.mode);
    this.#module._lame_set_quality(gfp, this.#opt.quality);
    // Always set the VBR mode explicitly — VbrMode.OFF (vbr_off) is the CBR path.
    // The previous one-arg call passed an implicit 0, so VBR never actually engaged.
    this.#module._lame_set_VBR(gfp, this.#opt.vbrMode);
    // Only meaningful under true VBR; harmless to set otherwise.
    this.#module._lame_set_VBR_quality(gfp, this.#opt.vbrQuality);
    this.#module._lame_set_lowpassfreq(gfp, this.#opt.lowpassFreq);
    this.#module._lame_set_highpassfreq(gfp, this.#opt.highpassFreq);
    this.#module._lame_set_VBR_min_bitrate_kbps(gfp, this.#opt.vbrMinBitrate);
    this.#module._lame_set_VBR_max_bitrate_kbps(gfp, this.#opt.vbrMaxBitrate);
    this.#module._lame_set_VBR_mean_bitrate_kbps(gfp, this.#opt.bitRate);
    this.#module._lame_set_disable_reservoir(
      gfp,
      this.#opt.disableReservoir ? 1 : 0,
    );
    const result = this.#module._lame_init_params(gfp);
    if (result < 0) {
      throw new Error("Configuration failed");
    }

    const flushBufPtr = this.#module._malloc(FLUSH_BUFF_SIZE);
    this.#lame = {
      gfp,
      flushBufPtr,
    };
  }

  /**
   * Encoder delay (priming samples) reported by LAME, in samples at the output
   * sample rate. Constant for the encoder's lifetime once params are set.
   */
  public get encoderDelay(): number {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }
    return this.#module._lame_get_encoder_delay(this.#lame.gfp);
  }

  public get outSampleRate(): number {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }
    return this.#module._lame_get_out_samplerate(this.#lame.gfp);
  }

  public get frameSize(): number {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }
    return this.#module._lame_get_framesize(this.#lame.gfp);
  }

  public get granules(): 1 | 2 {
    return this.frameSize === 576 ? 1 : 2;
  }

  public encode(channels: Float32Array[]) {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }
    if (channels.length === 0) {
      throw new Error("Channel length can't be 0");
    }
    if (channels.length !== this.#opt.numChannels) {
      throw new Error("Channel count not matching option");
    }
    if (channels.some((x) => x.length !== channels[0].length)) {
      const errorMessage = `Invalid argument: channels don't have the same length: ${channels.map((x) => x.length).join(", ")}`;
      throw new Error(errorMessage);
    }

    // JavaScript arrays index by element, not by byte.
    // Imagine _malloc allocates space for your audio and returns a pointer of 400.
    // If you tell JS to write to HEAPU8[400], it writes to byte 400.
    //
    // (Because 400 * 1 = 400).
    // If you tell JS to write to HEAPF32[400], JavaScript assumes you mean the 400th float.
    // Since every float is 4 bytes long, it will actually write to byte 1600 ($400 \times 4$).
    // You just wrote way past your allocated memory and probably crashed your app!
    const pointers = channels.map((x) => {
      const pointer = this.#module._malloc(
        x.length * Float32Array.BYTES_PER_ELEMENT,
      );
      this.#module.HEAPF32.set(x, pointer / Float32Array.BYTES_PER_ELEMENT);
      return pointer;
    });

    // 1.25*num_samples + 7200 is straight from lame's docs. it represents the worse case lame will need
    // for mp3
    const mp3bufSize = Math.ceil(1.25 * channels[0].length + 7200);
    const mp3bufPtr = this.#module._malloc(mp3bufSize);
    try {
      const bytesWritten = this.#module._lame_encode_buffer_ieee_float(
        this.#lame.gfp,
        pointers[0],
        // just pass 0 since this is going to be ignored anyway when channel size is 0
        // see lame_encode_buffer_template in lame.c
        pointers[1] ?? 0,
        channels[0].length,
        mp3bufPtr,
        mp3bufSize,
      );

      let mp3Data: Uint8Array;
      if (bytesWritten > 0) {
        mp3Data = this.#module.HEAPU8.slice(
          mp3bufPtr,
          mp3bufPtr + bytesWritten,
        );
      } else {
        mp3Data = new Uint8Array(0);
      }
      return mp3Data;
    } finally {
      this.#module._free(mp3bufPtr);
      pointers.forEach((pointer) => this.#module._free(pointer));
    }
  }

  public encodeInterleavedInt16(lr: Int16Array) {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }

    const lrPointer = this.#module._malloc(
      lr.length * Int16Array.BYTES_PER_ELEMENT,
    );
    this.#module.HEAP16.set(lr, lrPointer / Int16Array.BYTES_PER_ELEMENT);

    const mp3bufSize = Math.ceil(1.25 * lr.length + 7200);
    const mp3bufPtr = this.#module._malloc(mp3bufSize);

    try {
      const bytesWritten = this.#module._lame_encode_buffer_interleaved(
        this.#lame.gfp,
        lrPointer,
        lr.length / this.#opt.numChannels,
        mp3bufPtr,
        mp3bufSize,
      );

      let mp3Data: Uint8Array;
      if (bytesWritten > 0) {
        mp3Data = this.#module.HEAPU8.slice(
          mp3bufPtr,
          mp3bufPtr + bytesWritten,
        );
      } else {
        mp3Data = new Uint8Array(0);
      }

      return mp3Data;
    } finally {
      this.#module._free(mp3bufPtr);
      this.#module._free(lrPointer);
    }
  }

  /**
    lame_encode_flush will flush the buffers and may return a 
    final few mp3 frames.  mp3buffer should be at least 7200 bytes.
    return code = number of bytes output to mp3buffer.  This can be 0.
   */
  public flush() {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }

    const flushBytesWritten = this.#module._lame_encode_flush(
      this.#lame.gfp,
      this.#lame.flushBufPtr,
      FLUSH_BUFF_SIZE,
    );

    let chunks: Uint8Array;
    if (flushBytesWritten > 0) {
      chunks = this.#module.HEAPU8.slice(
        this.#lame.flushBufPtr,
        this.#lame.flushBufPtr + flushBytesWritten,
      );
    } else {
      chunks = new Uint8Array(0);
    }

    return chunks;
  }

  /*****************************************************************
 Flush mp3 buffer, pad with ancillary data so last frame is complete.
 Reset reservoir size to 0
 but keep all PCM samples and MDCT data in memory
 This option is used to break a large file into several mp3 files
 that when concatenated together will decode with no gaps
 Because we set the reservoir=0, they will also decode seperately
 with no errors.
*********************************************************************/
  public flushGapless() {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }

    const flushBytesWritten = this.#module._lame_encode_flush_nogap(
      this.#lame.gfp,
      this.#lame.flushBufPtr,
      FLUSH_BUFF_SIZE,
    );

    let chunks: Uint8Array;
    if (flushBytesWritten > 0) {
      chunks = this.#module.HEAPU8.slice(
        this.#lame.flushBufPtr,
        this.#lame.flushBufPtr + flushBytesWritten,
      );
    } else {
      chunks = new Uint8Array(0);
    }

    return chunks;
  }

  public free() {
    if (!this.#lame) {
      throw new InitializationFailed("Lame not initialized");
    }

    this.#module._lame_close(this.#lame.gfp);
    this.#module._free(this.#lame.flushBufPtr);
    this.#lame = null;
  }
}
