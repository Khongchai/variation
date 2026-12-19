import {
  WAV_HEADER_BYTES,
  WavBitDepth,
  WavOptions,
} from "@/lib/wavcodec/types";
import { wavHeader } from "@/lib/wavcodec/wav-header";

const BUFFER_FRAMES = 64_000;
const FLOAT_BIT_DEPTH = 32;
const BYTE_BITS = 8;

export type PcmWavBitDepth = Exclude<WavBitDepth, 8>;

export type WavSink = {
  write(bytes: Uint8Array, options: { at: number }): unknown;
};

export class PcmWavWriter {
  readonly #sink: WavSink;
  readonly #numberOfChannels: number;
  readonly #bitDepth: PcmWavBitDepth;
  readonly #bufferFrames: number;
  readonly #buffer: Float32Array;
  readonly #integers: Uint8Array;
  readonly #bytesPerSample: number;
  #filledFrames = 0;
  #totalFrames = 0;
  #writtenBytes = 0;

  public constructor(
    sink: WavSink,
    numberOfChannels: number,
    bitDepth: PcmWavBitDepth = FLOAT_BIT_DEPTH,
    bufferFrames = BUFFER_FRAMES,
  ) {
    this.#sink = sink;
    this.#numberOfChannels = numberOfChannels;
    this.#bitDepth = bitDepth;
    this.#bufferFrames = bufferFrames;
    const samples = bufferFrames * numberOfChannels;
    this.#buffer = new Float32Array(samples);

    this.#bytesPerSample = bitDepth / BYTE_BITS;
    this.#integers = new Uint8Array(
      WavOptions.isFloat(bitDepth) ? 0 : samples * this.#bytesPerSample,
    );
  }

  public get totalFrames() {
    return this.#totalFrames;
  }

  public write(channels: Float32Array[]) {
    const frames = channels[0]?.length ?? 0;
    const channelCount = this.#numberOfChannels;
    let at = 0;
    while (at < frames) {
      const take = Math.min(
        frames - at,
        this.#bufferFrames - this.#filledFrames,
      );
      for (let c = 0; c < channelCount; c++) {
        const source = channels[c];
        let out = this.#filledFrames * channelCount + c;
        for (let i = at; i < at + take; i++) {
          this.#buffer[out] = source[i];
          out += channelCount;
        }
      }
      at += take;
      this.#filledFrames += take;
      this.#totalFrames += take;
      if (this.#filledFrames === this.#bufferFrames) this.#flush();
    }
  }

  public finish(sampleRate: number) {
    if (this.#filledFrames > 0) this.#flush();
    this.#sink.write(
      wavHeader(
        this.#writtenBytes,
        sampleRate,
        this.#numberOfChannels,
        this.#bitDepth,
      ),
      { at: 0 },
    );
  }

  #flush() {
    const samples = this.#filledFrames * this.#numberOfChannels;
    const bytes = WavOptions.isFloat(this.#bitDepth)
      ? new Uint8Array(
          this.#buffer.buffer,
          0,
          samples * Float32Array.BYTES_PER_ELEMENT,
        )
      : this.#toIntegers(samples);
    this.#sink.write(bytes, { at: WAV_HEADER_BYTES + this.#writtenBytes });
    this.#writtenBytes += bytes.length;
    this.#filledFrames = 0;
  }

  #toIntegers(samples: number) {
    const fullScale = 2 ** (this.#bitDepth - 1);
    const out = this.#integers;
    let at = 0;
    for (let i = 0; i < samples; i++) {
      const value = Math.max(
        -fullScale,
        Math.min(fullScale - 1, Math.round(this.#buffer[i] * fullScale)),
      );
      for (let b = 0; b < this.#bytesPerSample; b++) {
        out[at++] = (value >> (b * BYTE_BITS)) & 0xff;
      }
    }
    return out.subarray(0, at);
  }
}
