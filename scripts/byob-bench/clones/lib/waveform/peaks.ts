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
  private readonly _min: Float32Array;
  private readonly _max: Float32Array;
  private _bin = 0;
  private _binMin = Infinity;
  private _binMax = -Infinity;
  private _inBin = 0;
  private _frames = 0;
  private _carry = new Uint8Array(0);

  public constructor(
    private readonly _format: WaveFormat,
    private readonly _samplesPerBin: number,
  ) {
    const bins = Math.ceil(_format.totalFrames / _samplesPerBin);
    this._min = new Float32Array(bins);
    this._max = new Float32Array(bins);
  }

  public push(bytes: Uint8Array) {
    const joined = this._joinCarry(bytes);
    const frameBytes = this._format.frameBytes;
    const whole = Math.floor(joined.byteLength / frameBytes) * frameBytes;
    this._carry = joined.slice(whole);

    const view = new DataView(joined.buffer, joined.byteOffset, whole);
    const channels = this._format.channels;
    const bytesPerSample = this._format.bytesPerSample;
    for (let offset = 0; offset < whole; offset += frameBytes) {
      if (this._frames >= this._format.totalFrames) break;
      let sum = 0;
      for (let ch = 0; ch < channels; ch++) {
        sum += this._format.readSample(view, offset + ch * bytesPerSample);
      }
      this._accumulate(sum / channels);
    }
  }

  public finish(): Peaks {
    if (this._inBin > 0) this._commitBin();
    return new Peaks(
      this._min,
      this._max,
      this._samplesPerBin,
      this._format.sampleRate,
      this._format.totalFrames,
    );
  }

  private _joinCarry(bytes: Uint8Array) {
    if (this._carry.byteLength === 0) return bytes;
    const joined = new Uint8Array(this._carry.byteLength + bytes.byteLength);
    joined.set(this._carry, 0);
    joined.set(bytes, this._carry.byteLength);
    return joined;
  }

  private _accumulate(sample: number) {
    if (sample < this._binMin) this._binMin = sample;
    if (sample > this._binMax) this._binMax = sample;
    this._inBin++;
    this._frames++;
    if (this._inBin === this._samplesPerBin) this._commitBin();
  }

  private _commitBin() {
    if (this._bin < this._min.length) {
      this._min[this._bin] = this._binMin;
      this._max[this._bin] = this._binMax;
    }
    this._bin++;
    this._binMin = Infinity;
    this._binMax = -Infinity;
    this._inBin = 0;
  }
}
