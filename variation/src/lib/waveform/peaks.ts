import { WaveFormat } from "./wave-format";

export class Peaks {
  public constructor(
    public readonly min: Float32Array,
    public readonly max: Float32Array,
    public readonly samplesPerBin: number,
    public readonly sampleRate: number,
    public readonly totalFrames: number,
  ) {}

  public get binCount() {
    return this.min.length;
  }

  public get durationSeconds() {
    return this.totalFrames / this.sampleRate;
  }
}

export class PeakBuilder {
  readonly #format: WaveFormat;
  readonly #samplesPerBin: number;
  readonly #min: Float32Array;
  readonly #max: Float32Array;
  #bin = 0;
  #binMin = Infinity;
  #binMax = -Infinity;
  #inBin = 0;
  #frames = 0;
  #carry = new Uint8Array(0);

  public constructor(format: WaveFormat, samplesPerBin: number) {
    this.#format = format;
    this.#samplesPerBin = samplesPerBin;
    const bins = Math.ceil(format.totalFrames / samplesPerBin);
    this.#min = new Float32Array(bins);
    this.#max = new Float32Array(bins);
  }

  public push(bytes: Uint8Array) {
    const joined = this.#joinCarry(bytes);
    const frameBytes = this.#format.frameBytes;
    const whole = Math.floor(joined.byteLength / frameBytes) * frameBytes;
    this.#carry = joined.slice(whole);

    const view = new DataView(joined.buffer, joined.byteOffset, whole);
    const channels = this.#format.channels;
    const bytesPerSample = this.#format.bytesPerSample;
    for (let offset = 0; offset < whole; offset += frameBytes) {
      if (this.#frames >= this.#format.totalFrames) break;
      let sum = 0;
      for (let ch = 0; ch < channels; ch++) {
        sum += this.#format.readSample(view, offset + ch * bytesPerSample);
      }
      this.#accumulate(sum / channels);
    }
  }

  public finish(): Peaks {
    if (this.#inBin > 0) this.#commitBin();
    return new Peaks(
      this.#min,
      this.#max,
      this.#samplesPerBin,
      this.#format.sampleRate,
      this.#format.totalFrames,
    );
  }

  #joinCarry(bytes: Uint8Array) {
    if (this.#carry.byteLength === 0) return bytes;
    const joined = new Uint8Array(this.#carry.byteLength + bytes.byteLength);
    joined.set(this.#carry, 0);
    joined.set(bytes, this.#carry.byteLength);
    return joined;
  }

  #accumulate(sample: number) {
    if (sample < this.#binMin) this.#binMin = sample;
    if (sample > this.#binMax) this.#binMax = sample;
    this.#inBin++;
    this.#frames++;
    if (this.#inBin === this.#samplesPerBin) this.#commitBin();
  }

  #commitBin() {
    if (this.#bin < this.#min.length) {
      this.#min[this.#bin] = this.#binMin;
      this.#max[this.#bin] = this.#binMax;
    }
    this.#bin++;
    this.#binMin = Infinity;
    this.#binMax = -Infinity;
    this.#inBin = 0;
  }
}
