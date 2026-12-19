import { CPointer } from "../types";
import { opusEncoderCtls } from "./ctls";
import { opusStrError } from "./error";
import {
  InitializationFailed,
  OpusModule,
  OpusOptions,
  PACKET_MAX_SIZE,
} from "./types";

export class InvalidFrameSizeError extends Error {}

export class OpusEncoder {
  readonly #module: OpusModule;
  readonly #opt: OpusOptions;
  readonly #encoder: CPointer;

  readonly #outputPtr: CPointer;
  readonly #inputPtr: CPointer;
  public readonly frameSize: number;
  /**
   * Float32 samples count in all channels
   */
  readonly #samplesCount: number;
  /**
   * Look ahead per-channel in sample count.
   */
  readonly #lookahead: number;

  /**
   * @throws {InitializationFailed}
   */
  public constructor(module: OpusModule, opt: OpusOptions) {
    this.#module = module;
    this.#opt = opt;
    if (this.#opt.numChannels !== 1 && this.#opt.numChannels !== 2) {
      throw new Error(`Invalid num channels: ${this.#opt.numChannels}`);
    }

    {
      const initError = this.#module._malloc(4);
      const opus = this.#module._opus_encoder_create(
        this.#opt.sampleRate,
        this.#opt.numChannels,
        this.#opt.application,
        initError,
      );
      const error = this.#module.HEAP32[initError >> 2];
      if (error < 0) {
        throw new Error(`Failed to create an encoder: ${opusStrError(error)}`);
      }
      this.#encoder = opus;
      this.#module._free(initError);
    }

    for (const [request, value] of opusEncoderCtls(this.#opt)) {
      const err = this.#module._variation_opus_encoder_set_int(
        this.#encoder,
        request,
        value,
      );
      if (err < 0) {
        this.#module._opus_encoder_destroy(this.#encoder);
        throw new InitializationFailed(
          `ctl set ${request} = ${value} failed: ${opusStrError(err)}`,
        );
      }
    }

    this.frameSize = OpusOptions.calculateFrameSize(
      this.#opt.sampleRate,
      this.#opt.frameMs,
    );

    {
      const interleavedLength = this.frameSize * this.#opt.numChannels;
      this.#samplesCount = interleavedLength * Float32Array.BYTES_PER_ELEMENT;
      this.#inputPtr = this.#module._malloc(this.#samplesCount);
      this.#outputPtr = this.#module._malloc(PACKET_MAX_SIZE);
    }

    this.#lookahead = this.#module._variation_opus_encoder_get_lookahead(
      this.#encoder,
    );
  }

  public get lookahead() {
    return this.#lookahead;
  }

  /**
   * Opus only supports a few frame size. With minimum of 100ms chunk for SILK 
  
  ```c
    #define OPUS_FRAMESIZE_ARG                   5000 
    #define OPUS_FRAMESIZE_2_5_MS                5001 
    #define OPUS_FRAMESIZE_5_MS                  5002 
    #define OPUS_FRAMESIZE_10_MS                 5003 
    #define OPUS_FRAMESIZE_20_MS                 5004 
    #define OPUS_FRAMESIZE_40_MS                 5005 
    #define OPUS_FRAMESIZE_60_MS                 5006 
    #define OPUS_FRAMESIZE_80_MS                 5007 
    #define OPUS_FRAMESIZE_100_MS                5008 
    #define OPUS_FRAMESIZE_120_MS                5009 
    ```

    ```c
    opus_int32 frame_size_select(int application, opus_int32 frame_size, int variable_duration, opus_int32 Fs)
    {
        // ...
        if (application == OPUS_APPLICATION_RESTRICTED_SILK && new_size < Fs/100)
            return -1;
        return new_size;
    }
    ```

    To make this encoder compatible with all frame size, we will set it to 100

    Frame size is samplingRate / frameDuration, for example 44.1khz is 44,100 / 100 = 441
  */
  public encode(channels: Float32Array[]): Uint8Array {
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
    if (channels.some((x) => x.length !== this.frameSize)) {
      const errorMessage = `Invalid frame size, got: [${channels.map((x) => x.length).join(", ")}] but expected [${this.frameSize}, ${this.frameSize}]`;
      throw new InvalidFrameSizeError(errorMessage);
    }

    // interleave data
    const wasmInputBuffer = new Float32Array(
      this.#module.HEAPF32.buffer,
      this.#inputPtr,
      this.#samplesCount,
    );

    let pos = 0;
    for (let i = 0; i < this.frameSize; i++) {
      for (let chan = 0; chan < channels.length; chan++) {
        wasmInputBuffer[pos++] = channels[chan][i];
      }
    }

    const encodedBytes = this.#module._opus_encode_float(
      this.#encoder,
      this.#inputPtr,
      this.frameSize,
      this.#outputPtr,
      PACKET_MAX_SIZE,
    );

    if (encodedBytes < 0) {
      throw new InitializationFailed(
        "Opus encoding failed with error " + opusStrError(encodedBytes),
      );
    }

    const encodedData = new Uint8Array(
      this.#module.HEAPU8.buffer,
      this.#outputPtr,
      encodedBytes,
    );

    return encodedData.slice();
  }

  public flush(): Uint8Array {
    return new Uint8Array();
  }

  public free() {
    this.#module._free(this.#outputPtr);
    this.#module._free(this.#inputPtr);
    this.#module._opus_encoder_destroy(this.#encoder);
  }
}
