import { WavOptions } from "./types";

export class WavDecoder {
  readonly #opt: WavOptions;
  readonly #bytesPerSample: number;
  readonly #scale: number;
  readonly #encodedChannels: number;

  public constructor(opt: WavOptions) {
    this.#opt = opt;
    this.#bytesPerSample = this.#opt.bitDepth / 8;
    this.#scale = 1 / 2 ** (this.#opt.bitDepth - 1);
    this.#encodedChannels = WavOptions.outputChannels(this.#opt);
  }

  public decode(bytes: Uint8Array): Float32Array[] {
    const bytesPerFrame = this.#bytesPerSample * this.#encodedChannels;
    const frames = Math.floor(bytes.length / bytesPerFrame);
    const decoded = Array.from(
      { length: this.#encodedChannels },
      () => new Float32Array(frames),
    );
    const float = WavOptions.isFloat(this.#opt.bitDepth);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    let offset = 0;
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < this.#encodedChannels; c++) {
        decoded[c][i] = float
          ? // fast path when float just read view directly with no scaling
            // since number is already float
            view.getFloat32(offset, true)
          : this.#readSample(bytes, offset) * this.#scale;
        offset += this.#bytesPerSample;
      }
    }
    if (this.#encodedChannels === this.#opt.numChannels) return decoded;
    return Array.from({ length: this.#opt.numChannels }, () => decoded[0]);
  }

  #readSample(bytes: Uint8Array, offset: number): number {
    switch (this.#opt.bitDepth) {
      case 8:
        return bytes[offset] - 128;
      case 16:
        return ((bytes[offset] | (bytes[offset + 1] << 8)) << 16) >> 16;
      case 24:
        return (
          ((bytes[offset] |
            (bytes[offset + 1] << 8) |
            (bytes[offset + 2] << 16)) <<
            8) >>
          8
        );
      case 32:
        throw new Error("32-bit input is float and is read with getFloat32");
    }
  }
}
