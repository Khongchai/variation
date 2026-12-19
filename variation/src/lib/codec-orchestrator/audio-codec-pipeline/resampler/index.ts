export const resampler = {
  getRate(fromSampleRate: number, toSampleRate: number) {
    // example, if we resample 44100  to 48000, audio is ~1.08843x longer
    // | 48000 / 44100
    const r = toSampleRate / fromSampleRate;
    return r;
  },
  linear(input: Float32Array[], newRate: number): Float32Array[] {
    if (input.length === 0) {
      return [];
    }

    const outLength = Math.floor(input[0].length * newRate);
    const invR = 1 / newRate;
    const out = input.map(() => new Float32Array(outLength));

    for (let channel = 0; channel < input.length; channel++) {
      let r = 0;
      for (let outSample = 0; outSample < outLength; outSample++, r += invR) {
        const from = Math.floor(r);
        const to = from + 1;

        // the fractional part
        const k = r - from;

        if (to >= input[channel].length) {
          // such a case can happen.
          // rate = 0.25
          // in = [1,2]
          // | 2 / 0.25
          // out = [1,1.25,1.5,1.75, 2, 2, 2, 2]
          out[channel][outSample] = input[channel].at(-1)!;
          continue;
        }

        // a + (b-a) * t
        out[channel][outSample] =
          input[channel][from] +
          (input[channel][to] - input[channel][from]) * k;
      }
    }

    return out;
  },
};

const ZERO_CROSSINGS = 16;
const TABLE_OVERSAMPLE = 128;
const ROLLOFF = 0.9;

export class SincResampler {
  readonly #channels: number;
  public static create(fromRate: number, toRate: number, channels: number) {
    return new SincResampler(fromRate, toRate, channels);
  }

  readonly #step: number;
  readonly #half: number;
  readonly #table: Float32Array;
  #history: Float32Array[];
  #phase = 0;

  private constructor(fromRate: number, toRate: number, channels: number) {
    this.#channels = channels;
    this.#step = fromRate / toRate;
    const cutoff = 0.5 * Math.min(1, toRate / fromRate) * ROLLOFF;
    this.#half = Math.ceil(ZERO_CROSSINGS / (2 * cutoff));
    this.#table = SincResampler.#buildTable(cutoff, this.#half);
    this.#history = Array.from({ length: channels }, () => new Float32Array(0));
  }

  public get latencyInputSamples() {
    return this.#half;
  }

  public reset() {
    this.#history = this.#history.map(() => new Float32Array(0));
    this.#phase = 0;
  }

  public process(input: Float32Array[]): Float32Array[] {
    if (input.length !== this.#channels) {
      throw new Error(
        `Expected ${this.#channels} channels, got ${input.length}`,
      );
    }
    const buffers = input.map((chunk, c) => {
      const joined = new Float32Array(this.#history[c].length + chunk.length);
      joined.set(this.#history[c], 0);
      joined.set(chunk, this.#history[c].length);
      return joined;
    });
    const available = buffers[0].length;
    const lastCenter = available - 1 - this.#half;
    const count =
      lastCenter < this.#phase
        ? 0
        : Math.floor((lastCenter - this.#phase) / this.#step) + 1;

    const out = buffers.map(() => new Float32Array(count));
    for (let k = 0; k < count; k++) {
      const t = this.#phase + k * this.#step;
      const first = Math.max(0, Math.ceil(t - this.#half));
      const last = Math.min(available - 1, Math.floor(t + this.#half));
      for (let c = 0; c < this.#channels; c++) {
        const buffer = buffers[c];
        let sum = 0;
        for (let n = first; n <= last; n++) {
          sum += buffer[n] * this.#kernel(n - t);
        }
        out[c][k] = sum;
      }
    }

    const nextPhase = this.#phase + count * this.#step;
    const keepFrom = Math.max(0, Math.floor(nextPhase) - this.#half);
    this.#history = buffers.map((b) => b.slice(keepFrom));
    this.#phase = nextPhase - keepFrom;
    return out;
  }

  public flush(): Float32Array[] {
    const tail = this.process(
      Array.from(
        { length: this.#channels },
        () => new Float32Array(this.#half + 1),
      ),
    );
    this.reset();
    return tail;
  }

  #kernel(offset: number) {
    const position = Math.abs(offset) * TABLE_OVERSAMPLE;
    const index = Math.floor(position);
    if (index + 1 >= this.#table.length) return 0;
    const fraction = position - index;
    return (
      this.#table[index] +
      (this.#table[index + 1] - this.#table[index]) * fraction
    );
  }

  static #buildTable(cutoff: number, half: number) {
    const length = half * TABLE_OVERSAMPLE + 2;
    const table = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const u = i / TABLE_OVERSAMPLE;
      if (u >= half) break;
      const x = 2 * cutoff * u;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const w = u / half;
      const blackman =
        0.42 + 0.5 * Math.cos(Math.PI * w) + 0.08 * Math.cos(2 * Math.PI * w);
      table[i] = 2 * cutoff * sinc * blackman;
    }
    return table;
  }
}
