import { WavOptions } from "./types";

/**
  Encoding a wav is pretty weird because it's wav to wav. 

  So what makes sense in the context of Variation is a wav that 
  either matches the quality of source exactly or gets encoded into different
  bit depth or downsampled. No up sample or bit depth increase.
 */
export class WavEncoder {
  readonly #opt: WavOptions;
  readonly #bytesPerSample: number;
  readonly #fullScale: number;
  readonly #outputChannels: number;

  public constructor(opt: WavOptions) {
    this.#opt = opt;
    this.#bytesPerSample = this.#opt.bitDepth / 8;
    // Audio needs to swing both ways.
    // signed 2^(n-1) is has the same range as unsigned 2^(n)
    this.#fullScale = 2 ** (this.#opt.bitDepth - 1);
    this.#outputChannels = WavOptions.outputChannels(this.#opt);
  }

  public get bytesPerFrame() {
    return this.#bytesPerSample * this.#outputChannels;
  }

  public encode(channels: Float32Array[]): Uint8Array<ArrayBuffer> {
    if (channels.length === 0) return new Uint8Array(0);
    if (channels.length !== this.#opt.numChannels) {
      throw new Error(
        `Expected ${this.#opt.numChannels} channels, got ${channels.length}`,
      );
    }
    const frames = channels[0].length;
    const source =
      this.#outputChannels === 1 ? [this.#downmix(channels)] : channels;
    const out = new Uint8Array(frames * this.bytesPerFrame);
    if (WavOptions.isFloat(this.#opt.bitDepth)) {
      return this.#encodeFloat(source, frames, out);
    }
    let offset = 0;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < this.#outputChannels; c++) {
        const sample = source[c][i];
        // I'll use 256 (8bit) as example here,
        // this maps -1 and 1 to -(128) to 127
        const quantized = this.#quantize(sample);
        offset = this.#writeSample(out, offset, quantized);
      }
    }
    return out;
  }

  /**
   * Direct copy to byte array view, but also interleave
   */
  #encodeFloat(
    source: Float32Array[],
    frames: number,
    out: Uint8Array<ArrayBuffer>,
  ): Uint8Array<ArrayBuffer> {
    const view = new DataView(out.buffer);
    let offset = 0;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < this.#outputChannels; c++) {
        view.setFloat32(offset, source[c][i], true);
        offset += 4;
      }
    }
    return out;
  }

  #downmix(channels: Float32Array[]): Float32Array {
    const frames = channels[0].length;
    const mono = new Float32Array(frames);
    const scale = 1 / channels.length;
    for (let i = 0; i < frames; i++) {
      let sum = 0;
      for (const channel of channels) sum += channel[i];
      mono[i] = sum * scale;
    }
    return mono;
  }

  #quantize(sample: number): number {
    // we are shifting signed range into an unsigned range
    // so this step is not enough, we also need the _writeSample step.
    // | sample = 1
    // | fullScale = 2 ** (8 - 1)
    // | scaled = (sample * fullScale)
    const noise = this.#opt.dither ? Math.random() - Math.random() : 0;
    const scaled = Math.round(sample * this.#fullScale + noise);
    return Math.max(-this.#fullScale, Math.min(this.#fullScale - 1, scaled));
  }

  #writeSample(out: Uint8Array, offset: number, value: number) {
    switch (this.#opt.bitDepth) {
      case 8:
        out[offset] = value + 128;
        return offset + 1;
      case 16:
        out[offset] = value & 0xff;
        // same as above but shift to the right by eight bits and then
        // AND against a full byte of (11111111)
        out[offset + 1] = (value >> 8) & 0xff;
        return offset + 2;
      case 24:
        out[offset] = value & 0xff;
        out[offset + 1] = (value >> 8) & 0xff;
        out[offset + 2] = (value >> 16) & 0xff;
        return offset + 3;
      case 32:
        throw new Error(
          "32-bit output is float and is written by _encodeFloat",
        );
    }
  }
}
