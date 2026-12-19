/// <reference lib="webworker" />

import { FlacToPcm } from "@/lib/pcm-source-file/opfs/flac-to-pcm";
import { Mp3ToPcm } from "@/lib/pcm-source-file/opfs/mp3-to-pcm";
import { OpusToPcm } from "@/lib/pcm-source-file/opfs/opus-to-pcm";
import {
  PcmWavBitDepth,
  PcmWavWriter,
  WavSink,
} from "@/lib/pcm-source-file/opfs/pcm-wav-writer";

export type SinkKind = "opfs" | "none" | "hash";

export type ConvertRequest = { file: File; sink: SinkKind };

export type ConvertResponse =
  | {
      type: "done";
      convertMs: number;
      frames: number;
      channels: number;
      sampleRate: number;
      wavBytes: number;
      dataHash: string;
    }
  | { type: "failed"; message: string };

const WAV_HEADER_BYTES = 44;
const SAMPLE_RATE_OFFSET = 24;

const FNV_OFFSET = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

class MeasuringSink {
  public bytes = 0;
  public sampleRate = 0;
  private _hash = FNV_OFFSET;

  public constructor(
    private readonly _target: WavSink | null,
    private readonly _hashData: boolean,
  ) {}

  public get dataHash() {
    return this._hashData ? (this._hash >>> 0).toString(16).padStart(8, "0") : "";
  }

  public write(bytes: Uint8Array, options: { at: number }) {
    if (this._hashData && options.at >= WAV_HEADER_BYTES) {
      let hash = this._hash;
      for (let i = 0; i < bytes.length; i++) {
        hash = Math.imul(hash ^ bytes[i], FNV_PRIME);
      }
      this._hash = hash;
    }
    this.bytes = Math.max(this.bytes, options.at + bytes.byteLength);
    if (options.at === 0 && bytes.byteLength === WAV_HEADER_BYTES) {
      this.sampleRate = new DataView(
        bytes.buffer,
        bytes.byteOffset,
        bytes.byteLength,
      ).getUint32(SAMPLE_RATE_OFFSET, true);
    }
    return this._target?.write(bytes, options);
  }
}

function converterFor(file: File) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  switch (extension) {
    case "mp3":
      return Mp3ToPcm.convert;
    case "opus":
    case "ogg":
      return OpusToPcm.convert;
    case "flac":
      return FlacToPcm.convert;
    default:
      throw new Error(`No converter for .${extension}`);
  }
}

async function convert({ file, sink }: ConvertRequest): Promise<ConvertResponse> {
  const name = `${crypto.randomUUID()}.wav`;
  const directory =
    sink === "opfs"
      ? await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("conversion-bench", { create: true })
      : null;
  const started = performance.now();
  const handle = directory
    ? await (
        await directory.getFileHandle(name, { create: true })
      ).createSyncAccessHandle()
    : null;
  const measuring = new MeasuringSink(handle, sink === "hash");
  let writer: PcmWavWriter | null = null;
  let channels = 0;
  await converterFor(file)(file, (numberOfChannels, bitDepth?: PcmWavBitDepth) => {
    channels = numberOfChannels;
    writer = new PcmWavWriter(measuring, numberOfChannels, bitDepth);
    return writer;
  });
  handle?.flush();
  handle?.close();
  const convertMs = performance.now() - started;
  await directory?.removeEntry(name);
  return {
    type: "done",
    convertMs,
    frames: (writer as PcmWavWriter | null)?.totalFrames ?? 0,
    channels,
    sampleRate: measuring.sampleRate,
    wavBytes: measuring.bytes,
    dataHash: measuring.dataHash,
  };
}

self.onmessage = async (event: MessageEvent<ConvertRequest>) => {
  try {
    self.postMessage(await convert(event.data));
  } catch (error) {
    self.postMessage({
      type: "failed",
      message: error instanceof Error ? error.message : String(error),
    } satisfies ConvertResponse);
  }
};
