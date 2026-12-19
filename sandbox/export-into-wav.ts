// @ts-nocheck
import { CodecWorkerBridgeBase } from "@/lib/codec-orchestrator/audio-codec-pipeline/codec-worker-base";
import { Mp3CodecWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/mp3CodecWorker/bridge";
import { OpusCodecWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/opusCodecWorker/bridge";
import { resampler } from "@/lib/codec-orchestrator/audio-codec-pipeline/resampler";
import { LameOptions } from "@/lib/mp3codec/encoder";
import { OpusEncOptions } from "@/lib/opusenc/types";

export type ExportCodec =
  | { type: "mp3"; options: LameOptions }
  | { type: "opus"; options: OpusEncOptions };

const WAV_HEADER_SIZE = 44;
const WAV_BITS_PER_SAMPLE = 16;
const WAV_BYTES_PER_SAMPLE = WAV_BITS_PER_SAMPLE / 8;

function buildWavHeader(
  numChannels: number,
  sampleRate: number,
  dataBytes: number,
): Uint8Array<ArrayBuffer> {
  const header = new Uint8Array(WAV_HEADER_SIZE);
  const view = new DataView(header.buffer);
  const blockAlign = numChannels * WAV_BYTES_PER_SAMPLE;

  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  };

  ascii(0, "RIFF");
  view.setUint32(4, WAV_HEADER_SIZE - 8 + dataBytes, true);
  ascii(8, "WAVE");
  ascii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, WAV_BITS_PER_SAMPLE, true);
  ascii(36, "data");
  view.setUint32(40, dataBytes, true);

  return header;
}

function interleaveToInt16(channels: Float32Array[]): Int16Array<ArrayBuffer> {
  const numChannels = channels.length;
  const frames = channels[0].length;
  const out = new Int16Array(frames * numChannels);
  for (let frame = 0; frame < frames; frame++) {
    for (let channel = 0; channel < numChannels; channel++) {
      const clamped = Math.max(-1, Math.min(1, channels[channel][frame]));
      out[frame * numChannels + channel] =
        clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
    }
  }
  return out;
}

export class AudioExporter {
  private _finished = false;

  public constructor(
    private _codec: ExportCodec,
    private _sampleRate: number,
    private _dataSizeInSamples: number,
    private _pullSamples: (
      from: number,
      to: number,
    ) => Promise<Float32Array[] | null>,
  ) {}

  public async *export(
    fileHandle: FileSystemFileHandle,
  ): AsyncGenerator<{ progress: number }> {
    if (this._finished) {
      throw new Error(
        "This AudioExporter is already spent. Create a new one to export again.",
      );
    }
    this._finished = true;

    yield { progress: 0 };

    const bridge = await this._createBridge();
    const writableStream = await fileHandle.createWritable();

    let numChannels = this._codec.options.numChannels;
    let framesWritten = 0;

    const hop = this._sampleRate;
    let from = 0;
    try {
      await writableStream.write(
        buildWavHeader(numChannels, this._sampleRate, 0),
      );

      while (from < this._dataSizeInSamples) {
        const to = Math.min(from + hop, this._dataSizeInSamples);
        const samples = await this._pullSamples(from, to);
        if (samples == null) {
          break;
        }

        const input = bridge.resamplingRequired
          ? resampler.linear(
              samples,
              resampler.getRate(this._sampleRate, bridge.sampleRate),
            )
          : samples;

        const decoded = await bridge.encodeDecode(input);

        const out = bridge.resamplingRequired
          ? resampler.linear(
              decoded,
              resampler.getRate(bridge.sampleRate, this._sampleRate),
            )
          : decoded;

        if (out.length > 0 && out[0].length > 0) {
          numChannels = out.length;
          framesWritten += out[0].length;
          const pcm = interleaveToInt16(out);
          await writableStream.write(
            new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength),
          );
        }

        yield { progress: to / this._dataSizeInSamples };

        from = to;
      }

      await writableStream.write({
        type: "write",
        position: 0,
        data: buildWavHeader(
          numChannels,
          this._sampleRate,
          framesWritten * numChannels * WAV_BYTES_PER_SAMPLE,
        ),
      });
      yield { progress: 1 };
    } finally {
      await writableStream.close();
      await bridge.dispose();
    }
  }

  private async _createBridge(): Promise<CodecWorkerBridgeBase<unknown>> {
    const codec = this._codec;
    switch (codec.type) {
      case "mp3": {
        return Mp3CodecWorkerBridge.create(codec.options);
      }
      case "opus": {
        return OpusCodecWorkerBridge.create({
          sampleRate: codec.options.sampleRate,
          numChannels: codec.options.numChannels,
          application: codec.options.application,
        });
      }
      default: {
        throw new Error(
          `Unrecognized codec: ${JSON.stringify(codec satisfies never)}`,
        );
      }
    }
  }
}
