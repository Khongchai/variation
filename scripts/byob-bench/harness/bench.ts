import { WavSourceFile } from "@/lib/pcm-source-file/wav";
import { Mp3ToPcm } from "@/lib/pcm-source-file/indexdb/mp3-to-pcm";
import { OggPacketReader } from "@/lib/pcm-source-file/indexdb/ogg-packet-reader";
import { WaveFormat } from "@/lib/waveform/wave-format";
import { WaveReader } from "@/lib/wave/reader/wave-reader";
import { WaveFileInfo } from "@/lib/wave/info/wave-file-info";
import { Mp3ToPcm as ByobMp3ToPcm } from "../byob/lib/pcm-source-file/indexdb/mp3-to-pcm";
import { OggPacketReader as ByobOggPacketReader } from "../byob/lib/pcm-source-file/indexdb/ogg-packet-reader";
import { WaveReader as ByobWaveReader } from "../byob/lib/wave/reader/wave-reader";
import { ByobFileReader } from "../byob/lib/byob-file-reader";
import { Hasher, NullHasher } from "./hasher";
import { scanWithByob, scanWithSlices } from "./waveform-scan";
import type { PcmChunkWriter } from "@/lib/pcm-source-file/indexdb/pcm-chunk-writer";

const PLAYBACK_READ_FRAMES = 64_000;
const WAVEFORM_SAMPLES_PER_BIN = 512;

export type RunOptions = {
  scenario: "raw" | "waveform" | "wave-reader" | "mp3" | "ogg";
  variant: string;
  mode: "validate" | "measure";
  chunkBytes?: number;
};

export type RunResult = {
  ms: number;
  digest: string;
  underlyingReads?: number;
  calls?: number;
};

function selectedFile(): File {
  const input = document.getElementById("file") as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) throw new Error("no file selected");
  return file;
}

async function runRaw(
  file: File,
  variant: string,
  chunkBytes: number,
  hasher: Hasher,
) {
  let calls = 0;
  switch (variant) {
    case "slice": {
      for (let at = 0; at < file.size; at += chunkBytes) {
        hasher.bytes(
          new Uint8Array(await file.slice(at, at + chunkBytes).arrayBuffer()),
        );
        calls++;
      }
      return { calls, underlyingReads: calls };
    }
    case "stream": {
      const reader = file.stream().getReader();
      for (let r = await reader.read(); !r.done; r = await reader.read()) {
        hasher.bytes(r.value);
        calls++;
      }
      return { calls, underlyingReads: calls };
    }
    case "byob-loop":
    case "byob-min": {
      const reader = new ByobFileReader(
        file,
        chunkBytes,
        variant === "byob-min" ? "min" : "loop",
      );
      for (let chunk = await reader.read(); chunk; chunk = await reader.read()) {
        hasher.bytes(chunk);
        calls++;
      }
      return { calls, underlyingReads: reader.underlyingReads };
    }
  }
  throw new Error(`unknown raw variant ${variant}`);
}

async function runWaveform(file: File, variant: string, hasher: Hasher) {
  const source = new WavSourceFile(file);
  const format = WaveFormat.parse(await source.readHeader());
  const scan = variant.startsWith("byob") ? scanWithByob : scanWithSlices;
  const peaks = await scan(source, format, WAVEFORM_SAMPLES_PER_BIN);
  hasher.floats(peaks.min);
  hasher.floats(peaks.max);
  hasher.number(peaks.totalFrames);
  return { calls: peaks.binCount };
}

async function runWaveReader(file: File, variant: string, hasher: Hasher) {
  const source = new WavSourceFile(file);
  const info = await WaveFileInfo.fromSource(source);
  const context = new OfflineAudioContext(
    info.numberOfChannels,
    1,
    info.sampleRate,
  );
  const Reader = variant === "byob" ? ByobWaveReader : WaveReader;
  const reader = new Reader(source, info, context, PLAYBACK_READ_FRAMES);
  let calls = 0;
  for (let from = 0; from < info.totalFrames; from += PLAYBACK_READ_FRAMES) {
    const pcm = await reader.readPcmData(
      from,
      Math.min(from + PLAYBACK_READ_FRAMES, info.totalFrames),
    );
    if (!pcm) break;
    calls++;
    for (const channel of pcm) hasher.floats(channel);
  }
  return { calls };
}

async function runMp3(file: File, variant: string, hasher: Hasher) {
  let totalFrames = 0;
  let writes = 0;
  const writer = {
    get totalFrames() {
      return totalFrames;
    },
    async write(channels: Float32Array[]) {
      writes++;
      totalFrames += channels[0]?.length ?? 0;
      for (const channel of channels) hasher.floats(channel);
    },
    async finish(sampleRate: number) {
      hasher.number(sampleRate);
      hasher.number(totalFrames);
      return { key: { session: "", file: "" }, size: 0, headerBytes: 0, chunkBytes: 0 };
    },
  } as unknown as PcmChunkWriter;
  const Converter = variant.startsWith("byob") ? ByobMp3ToPcm : Mp3ToPcm;
  await Converter.convert(file, () => writer);
  return { calls: writes };
}

async function runOgg(file: File, variant: string, hasher: Hasher) {
  const Reader = variant.startsWith("byob") ? ByobOggPacketReader : OggPacketReader;
  const packets = new Reader(file);
  let calls = 0;
  for (let p = await packets.next(); p; p = await packets.next()) {
    hasher.bytes(p.data);
    hasher.number(p.granule);
    calls++;
  }
  return { calls };
}

async function run(options: RunOptions): Promise<RunResult> {
  const file = selectedFile();
  const hasher = options.mode === "validate" ? new Hasher() : new NullHasher();
  ByobFileReader.defaultFill = options.variant === "byob-min" ? "min" : "loop";
  const started = performance.now();
  let extra: { calls?: number; underlyingReads?: number };
  switch (options.scenario) {
    case "raw":
      extra = await runRaw(file, options.variant, options.chunkBytes ?? 0, hasher);
      break;
    case "waveform":
      extra = await runWaveform(file, options.variant, hasher);
      break;
    case "wave-reader":
      extra = await runWaveReader(file, options.variant, hasher);
      break;
    case "mp3":
      extra = await runMp3(file, options.variant, hasher);
      break;
    case "ogg":
      extra = await runOgg(file, options.variant, hasher);
      break;
  }
  return { ms: performance.now() - started, digest: hasher.digest(), ...extra };
}

async function probe() {
  const file = selectedFile();
  const report: Record<string, unknown> = {
    userAgent: navigator.userAgent,
    hasByobReaderGlobal: typeof ReadableStreamBYOBReader !== "undefined",
    crossOriginIsolated,
  };
  const defaultReader = file.stream().getReader();
  const defaultSizes: number[] = [];
  for (let i = 0; i < 8; i++) {
    const { value, done } = await defaultReader.read();
    if (done) break;
    defaultSizes.push(value.byteLength);
  }
  await defaultReader.cancel();
  report.defaultReaderChunkBytes = defaultSizes;

  try {
    const reader = file.stream().getReader({ mode: "byob" });
    report.blobStreamIsByteStream = true;
    let buffer = new ArrayBuffer(4 * 1024 * 1024);
    const original = buffer;
    const sizes: number[] = [];
    for (let i = 0; i < 8; i++) {
      const { value, done } = await reader.read(new Uint8Array(buffer));
      if (done || !value) break;
      sizes.push(value.byteLength);
      buffer = value.buffer;
    }
    report.byobChunkBytesInto4MiBView = sizes;
    report.inputBufferDetachedAfterRead = original.byteLength === 0;
    try {
      const requested = buffer.byteLength;
      const { value } = await reader.read(new Uint8Array(buffer), {
        min: requested,
      });
      report.minOptionRequestedBytes = requested;
      report.minOptionFilledBytes = value?.byteLength;
      report.minOptionHonoured = value?.byteLength === requested;
    } catch (error) {
      report.minOptionError = String(error);
    }
    await reader.cancel();
  } catch (error) {
    report.blobStreamIsByteStream = false;
    report.byobError = String(error);
  }
  return report;
}

Object.assign(window, { bench: { run, probe } });
