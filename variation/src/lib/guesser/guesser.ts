import { createFlacEncoderWorker } from "../flaccodec/create-worker";
import { FlacOptions } from "../flaccodec/options";
import { createMp3CodecWorker } from "../mp3codec/create-worker";
import { LameOptions } from "../mp3codec/encoder";
import { createOpusEncWorker } from "../opusenc/create-worker";
import { OpusEncOptions } from "../opusenc/types";

export type GuessResult = {
  ratio: number;
  estimatedOutputBytes: number;
};

type GuessEncoder = {
  encode(input: Float32Array[]): Promise<Uint8Array>;
  finish(): Promise<Uint8Array>;
  terminate(): Promise<void>;
};

type Window = { from: number; to: number };

const FULL_ENCODE_MAX_SECONDS = 60;
const WINDOW_COUNT = 6;
const WINDOW_SECONDS = 10;

export class Guesser {
  #pullSamples: (from: number, to: number) => Promise<Float32Array[] | null>;
  #sampleRate: number;
  #numChannels: number;
  #bytesPerSample: number;
  #totalSamples: number;
  readonly #windows: Window[];
  readonly #sampledLength: number;

  public constructor(
    pullSamples: (from: number, to: number) => Promise<Float32Array[] | null>,
    sampleRate: number,
    numChannels: number,
    bytesPerSample: number,
    totalSamples: number,
  ) {
    this.#pullSamples = pullSamples;
    this.#sampleRate = sampleRate;
    this.#numChannels = numChannels;
    this.#bytesPerSample = bytesPerSample;
    this.#totalSamples = totalSamples;
    this.#windows = this.#planWindows();
    this.#sampledLength = this.#windows.reduce(
      (acc, w) => acc + (w.to - w.from),
      0,
    );
  }

  #planWindows(): Window[] {
    const total = this.#totalSamples;
    if (total <= this.#sampleRate * FULL_ENCODE_MAX_SECONDS) {
      return [{ from: 0, to: total }];
    }
    const length = this.#sampleRate * WINDOW_SECONDS;
    const stride = (total - length) / (WINDOW_COUNT - 1);
    return Array.from({ length: WINDOW_COUNT }, (_, k) => {
      const from = Math.round(k * stride);
      return { from, to: from + length };
    });
  }

  public async guessMp3(
    options: LameOptions,
  ): Promise<AsyncGenerator<{ progress: number }, GuessResult, void>> {
    const worker = await createMp3CodecWorker(options);
    return this.#guess({
      encode: worker.encode,
      finish: worker.flushEncoder,
      terminate: worker.terminate,
    });
  }

  public async guessOpus(
    options: OpusEncOptions,
  ): Promise<AsyncGenerator<{ progress: number }, GuessResult, void>> {
    const worker = await createOpusEncWorker(options);
    return this.#guess({
      encode: worker.encode,
      finish: worker.finish,
      terminate: worker.terminate,
    });
  }

  public async guessFlac(
    options: FlacOptions,
  ): Promise<AsyncGenerator<{ progress: number }, GuessResult, void>> {
    const worker = await createFlacEncoderWorker(options);
    return this.#guess({
      encode: worker.encode,
      finish: async () => (await worker.finish()).data,
      terminate: worker.terminate,
    });
  }

  async *#guess(
    encoder: GuessEncoder,
  ): AsyncGenerator<{ progress: number }, GuessResult, void> {
    let sourceBytes = 0;
    let encodedBytes = 0;
    let consumed = 0;
    try {
      for (const window of this.#windows) {
        let from = window.from;
        while (from < window.to) {
          const to = Math.min(from + this.#sampleRate, window.to);
          const samples = await this.#pullSamples(from, to);
          if (samples == null) break;

          sourceBytes +=
            samples[0].length * this.#numChannels * this.#bytesPerSample;
          encodedBytes += (await encoder.encode(samples)).byteLength;

          consumed += to - from;
          from = to;
          yield { progress: consumed / this.#sampledLength };
        }
      }
      encodedBytes += (await encoder.finish()).byteLength;
    } finally {
      await encoder.terminate();
    }

    const ratio = sourceBytes === 0 ? 1 : encodedBytes / sourceBytes;
    const totalSourceBytes =
      this.#totalSamples * this.#numChannels * this.#bytesPerSample;
    return { ratio, estimatedOutputBytes: ratio * totalSourceBytes };
  }
}
