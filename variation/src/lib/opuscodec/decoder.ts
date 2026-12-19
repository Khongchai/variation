import { CNULL, CPointer } from "../types";
import { opusStrError } from "./error";
import {
  InitializationFailed,
  OpusModule,
  OpusOptions,
  PACKET_MAX_SIZE,
} from "./types";

export class OpusDecoder {
  readonly #module: OpusModule;
  readonly #opt: OpusOptions;
  #decoder: CPointer;
  #inputPtr: CPointer;
  #outputPtr: CPointer;
  /**
   Frame size per channel
   */
  public readonly frameSize: number;
  /**
   * Float32 samples count in all channels
   */
  readonly #samplesCount: number;

  #lastFrameLost = false;

  public constructor(module: OpusModule, opt: OpusOptions) {
    this.#module = module;
    this.#opt = opt;
    const error = this.#module._malloc(4);
    this.#decoder = this.#module._opus_decoder_create(
      this.#opt.sampleRate,
      this.#opt.numChannels,
      error,
    );
    if (error < 0) {
      throw new InitializationFailed(
        `Could not initialize opus decoder: ${opusStrError(error)}`,
      );
    }
    this.#module._free(error);

    this.frameSize = OpusOptions.calculateFrameSize(
      this.#opt.sampleRate,
      this.#opt.frameMs,
    );

    {
      // Decode is the mirror of encode, so the buffer roles flip:
      // input holds one COMPRESSED Opus packet (bytes)...
      this.#inputPtr = this.#module._malloc(PACKET_MAX_SIZE);
      this.#samplesCount = this.frameSize * this.#opt.numChannels;
      this.#outputPtr = this.#module._malloc(
        this.#samplesCount * Float32Array.BYTES_PER_ELEMENT,
      );
    }
  }

  /**
   * Passing null results in a packet drop
   */
  public decode(opusPacket?: Uint8Array): Float32Array[] {
    if (opusPacket != null && opusPacket.length === 0) {
      throw new Error("Opus packet is 0. This is impossible. Bug 4sho");
    }

    if (this.#opt.loss.recovery.recoveryMode !== "FEC") {
      const inputPointer = this.#stage(opusPacket);
      return this.#run(inputPointer, 0);
    }

    if (opusPacket == null) {
      if (this.#lastFrameLost) {
        // if n-1 lost, n lost, then for the last frame, plc it.
        return this.#run(0, 0);
      }
      this.#lastFrameLost = true;
      const emptyFrames = Array.from(
        { length: this.#opt.numChannels },
        () => new Float32Array(0),
      );
      return emptyFrames;
    }

    const packetLength = this.#stage(opusPacket);
    if (!this.#lastFrameLost) {
      return this.#run(packetLength, 0);
    }

    // FEC path
    this.#lastFrameLost = false;
    const hasLbrr =
      this.#module._opus_packet_has_lbrr(this.#inputPtr, packetLength) > 0;
    const recovered = hasLbrr ? this.#run(packetLength, 1) : this.#run(0, 0);
    const current = this.#run(packetLength, 0);
    const both = recovered.map((channel, i) => {
      const joined = new Float32Array(channel.length + current[i].length);
      joined.set(channel, 0);
      joined.set(current[i], channel.length);
      return joined;
    });
    return both;
  }

  #stage(opusPacket?: Uint8Array): number {
    if (!opusPacket) return 0;
    this.#module.HEAPU8.set(opusPacket, this.#inputPtr);
    return opusPacket.length;
  }

  #run(packetLength: number, decodeFec: 0 | 1): Float32Array[] {
    const samplesDecodedPerChannel = this.#module._opus_decode_float(
      this.#decoder,
      packetLength > 0 ? this.#inputPtr : CNULL,
      packetLength,
      this.#outputPtr,
      this.frameSize,
      decodeFec,
    );

    if (samplesDecodedPerChannel < 0) {
      throw new Error(`Opus decoding failed: ${samplesDecodedPerChannel}`);
    }

    const wasmOutputBuffer = new Float32Array(
      this.#module.HEAPF32.buffer,
      this.#outputPtr,
      samplesDecodedPerChannel * this.#opt.numChannels,
    );

    if (this.#opt.numChannels === 1) {
      const out = new Float32Array(samplesDecodedPerChannel);
      for (let i = 0; i < samplesDecodedPerChannel; i++) {
        out[i] = wasmOutputBuffer[i];
      }
      return [out];
    }

    const left = new Float32Array(samplesDecodedPerChannel);
    const right = new Float32Array(samplesDecodedPerChannel);
    for (let i = 0; i < samplesDecodedPerChannel; i++) {
      left[i] = wasmOutputBuffer[i * 2];
      right[i] = wasmOutputBuffer[i * 2 + 1];
    }
    return [left, right];
  }

  public free() {
    this.#module._free(this.#inputPtr);
    this.#module._free(this.#outputPtr);
    this.#module._opus_decoder_destroy(this.#decoder);
  }
}
