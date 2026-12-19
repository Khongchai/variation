import { SincResampler } from "@/lib/codec-orchestrator/audio-codec-pipeline/resampler";
import { createFlacEncoderWorker } from "@/lib/flaccodec/create-worker";
import { FlacOptions } from "@/lib/flaccodec/options";
import { createMp3CodecWorker } from "@/lib/mp3codec/create-worker";
import { LameOptions } from "@/lib/mp3codec/encoder";
import { createOpusEncWorker } from "@/lib/opusenc/create-worker";
import { OpusEncOptions } from "@/lib/opusenc/types";
import { createWavCodecWorker } from "@/lib/wavcodec/create-worker";
import { WAV_HEADER_BYTES, WavOptions } from "@/lib/wavcodec/types";
import { wavHeader } from "@/lib/wavcodec/wav-header";
import { PCMSourceFile } from "../pcm-source-file";
import { AudioFileInfo } from "../wave/info/type";
import { WaveFileInfo } from "../wave/info/wave-file-info";
import { WaveReader } from "../wave/reader/wave-reader";

export type ExportCodec =
  | { type: "mp3"; options: LameOptions }
  | { type: "opus"; options: OpusEncOptions }
  | { type: "wav"; options: WavOptions }
  | { type: "flac"; options: FlacOptions };

export const ExportCodec = {
  /**
   * Adjust the export option to match the header of the new file.
   */
  retarget(codec: ExportCodec, info: AudioFileInfo): ExportCodec {
    const sampleRate = info.sampleRate;
    const numChannels = info.numberOfChannels;
    switch (codec.type) {
      case "mp3": {
        const o = codec.options;
        const followsSource =
          o.outSampleRate === undefined || o.outSampleRate === o.sampleRate;
        return {
          type: "mp3",
          options: {
            ...o,
            sampleRate,
            numChannels,
            outSampleRate: followsSource ? sampleRate : o.outSampleRate,
          },
        };
      }
      case "opus": {
        return {
          type: "opus",
          options: { ...codec.options, sampleRate, numChannels },
        };
      }
      case "wav": {
        const o = codec.options;
        const sourceBitDepth = WavOptions.depthFromBytes(info.bytesPerSample);
        return {
          type: "wav",
          options: {
            ...o,
            sampleRate,
            numChannels,
            sourceBitDepth,
            targetSampleRate:
              o.targetSampleRate === o.sampleRate
                ? sampleRate
                : o.targetSampleRate,
            bitDepth:
              o.bitDepth === o.sourceBitDepth ? sourceBitDepth : o.bitDepth,
          },
        };
      }
      case "flac": {
        const o = codec.options;
        const sourceBitDepth = WavOptions.depthFromBytes(info.bytesPerSample);
        return {
          type: "flac",
          options: {
            ...o,
            sampleRate,
            numChannels,
            sourceBitDepth,
            targetSampleRate:
              o.targetSampleRate === o.sampleRate
                ? sampleRate
                : o.targetSampleRate,
            bitDepth:
              o.bitDepth === FlacOptions.depthFor(o.sourceBitDepth)
                ? FlacOptions.depthFor(sourceBitDepth)
                : o.bitDepth,
          },
        };
      }
      default: {
        throw new Error(
          `Unrecognized codec: ${JSON.stringify(codec satisfies never)}`,
        );
      }
    }
  },
};

export type ExportJob = {
  file: PCMSourceFile;
  handle: FileSystemFileHandle;
};

export type ExportFailure = {
  file: PCMSourceFile;
  error: unknown;
};

type ExportEncoder = {
  encode: (data: Float32Array[]) => Promise<Uint8Array<ArrayBuffer>>;
  finish: () => Promise<Uint8Array<ArrayBuffer>>;
  dispose: () => Promise<void>;
  headerBytes?: number;
  header?: (dataBytes: number) => Uint8Array<ArrayBuffer>;
};

export class AudioExporter {
  readonly #codec: ExportCodec;
  public static create(codec: ExportCodec): AudioExporter {
    return new AudioExporter(codec);
  }

  public static spawn(count: number, codec: ExportCodec): AudioExporter[] {
    return Array.from({ length: count }, () => AudioExporter.create(codec));
  }

  public static laneCountFor(jobs: number): number {
    const cores = navigator.hardwareConcurrency || 1;
    // all cores is gluttony...let's do cores.length - 1.
    return Math.max(1, Math.min(cores - 1, jobs));
  }

  private constructor(codec: ExportCodec) {
    this.#codec = codec;
  }

  public async *export(job: ExportJob): AsyncGenerator<{ progress: number }> {
    yield { progress: 0 };

    const info = await WaveFileInfo.fromSource(job.file);
    const codec = ExportCodec.retarget(this.#codec, info);
    const context = new OfflineAudioContext(
      info.numberOfChannels,
      1,
      info.sampleRate,
    );
    const hop = info.sampleRate;
    const reader = new WaveReader(job.file, info, context, hop);
    const totalFrames = reader.info.totalFrames;

    const encoder = await AudioExporter.#createEncoder(codec);
    const writableStream = await job.handle.createWritable();

    let from = 0;
    let dataBytes = 0;
    try {
      if (encoder.headerBytes) {
        await writableStream.write(new Uint8Array(encoder.headerBytes));
      }
      while (from < totalFrames) {
        const to = Math.min(from + hop, totalFrames);
        const samples = await reader.readPcmData(from, to);
        if (samples == null) {
          break;
        }

        const out = await encoder.encode(samples);
        if (out.byteLength > 0) {
          await writableStream.write(out);
          dataBytes += out.byteLength;
        }

        yield { progress: to / totalFrames };

        from = to;
      }

      const tail = await encoder.finish();
      if (tail.byteLength > 0) {
        await writableStream.write(tail);
        dataBytes += tail.byteLength;
      }
      if (encoder.header) {
        await writableStream.write({
          type: "write",
          position: 0,
          data: encoder.header(dataBytes),
        });
      }
      yield { progress: 1 };
    } finally {
      await writableStream.close();
      await encoder.dispose();
    }
  }

  static async #createEncoder(codec: ExportCodec): Promise<ExportEncoder> {
    switch (codec.type) {
      case "mp3": {
        const client = await createMp3CodecWorker(codec.options);
        return {
          encode: async (data) =>
            (await client.encode(data)) as Uint8Array<ArrayBuffer>,
          finish: async () =>
            (await client.flushEncoder()) as Uint8Array<ArrayBuffer>,
          dispose: () => client.terminate(),
        };
      }
      case "opus": {
        const options: OpusEncOptions = {
          ...codec.options,
          loss: {
            ...codec.options.loss,
            generation: { genMode: "none", ratio: 0 },
          },
        };
        const client = await createOpusEncWorker(options);
        return {
          encode: async (data) =>
            (await client.encode(data)) as Uint8Array<ArrayBuffer>,
          finish: async () =>
            (await client.finish()) as Uint8Array<ArrayBuffer>,
          dispose: () => client.terminate(),
        };
      }
      case "wav": {
        const options = codec.options;
        const client = await createWavCodecWorker(options);
        const resampling = options.sampleRate !== options.targetSampleRate;
        const toTargetRate = SincResampler.create(
          options.sampleRate,
          options.targetSampleRate,
          options.numChannels,
        );
        return {
          encode: async (data) =>
            (await client.encode(
              resampling ? toTargetRate.process(data) : data,
            )) as Uint8Array<ArrayBuffer>,
          finish: async () =>
            resampling
              ? ((await client.encode(
                  toTargetRate.flush(),
                )) as Uint8Array<ArrayBuffer>)
              : new Uint8Array(0),
          dispose: () => client.terminate(),
          headerBytes: WAV_HEADER_BYTES,
          header: (dataBytes) =>
            wavHeader(
              dataBytes,
              options.targetSampleRate,
              WavOptions.outputChannels(options),
              options.bitDepth,
            ),
        };
      }
      case "flac": {
        const client = await createFlacEncoderWorker(codec.options);
        let header = new Uint8Array(client.headerBytes);
        return {
          encode: (data) => client.encode(data),
          finish: async () => {
            const finished = await client.finish();
            header = finished.header;
            return finished.data;
          },
          dispose: () => client.terminate(),
          headerBytes: client.headerBytes,
          header: () => header,
        };
      }
      default: {
        throw new Error(
          `Unrecognized codec: ${JSON.stringify(codec satisfies never)}`,
        );
      }
    }
  }
}

export class ExportPool {
  public static async export(
    workers: AudioExporter[],
    work: ExportJob[],
    onProgress: (progress: readonly number[]) => void,
  ): Promise<ExportFailure[]> {
    const queue = work.map((job, index) => ({ job, index }));
    const progress = work.map(() => 0);
    const failures: ExportFailure[] = [];

    const pull = async (worker: AudioExporter) => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        try {
          for await (const step of worker.export(next.job)) {
            progress[next.index] = step.progress;
            onProgress([...progress]);
          }
        } catch (error) {
          failures.push({ file: next.job.file, error });
          progress[next.index] = 1;
          onProgress([...progress]);
        }
      }
    };

    await Promise.all(workers.map(pull));
    return failures;
  }
}
