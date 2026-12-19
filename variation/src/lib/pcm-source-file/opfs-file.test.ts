import { createEncoder } from "@/lib/mp3codec/create";
import { LameOptions } from "@/lib/mp3codec/encoder";
import { createFileEncoder } from "@/lib/opusenc/create";
import { OpusEncOptions } from "@/lib/opusenc/types";
import { WaveFileInfo } from "@/lib/wave/info/wave-file-info";
import { readFileSync } from "fs";
import { MPEGDecoder } from "mpg123-decoder";
import { describe, expect, it } from "vitest";
import { OPFSFile } from "./opfs-file";
import { FlacToPcm } from "./opfs/flac-to-pcm";
import { Mp3ToPcm } from "./opfs/mp3-to-pcm";
import { OpusToPcm } from "./opfs/opus-to-pcm";
import {
  PcmWavBitDepth,
  PcmWavWriter,
  WavSink,
} from "./opfs/pcm-wav-writer";
import { PCMSourceFile } from "./source";

const SMALL_BUFFER_FRAMES = 100;
const RAMP_FRAMES = 250;
const RAMP_SAMPLE_RATE = 8_000;
const STEREO = 2;
const WAV_HEADER_BYTES = 44;
const FLOAT_BYTES = 4;
const STEREO_FRAME_BYTES = STEREO * FLOAT_BYTES;
const OVERREAD_BYTES = 1000;
const MP3_SAMPLE_RATE = 44_100;
const MP3_SECONDS = 3;
const OPUS_SAMPLE_RATE = 48_000;
const OPUS_SECONDS = 2;
const LEFT_HZ = 440;
const RIGHT_HZ = 660;
const TONE_AMPLITUDE = 0.5;
const ENCODE_BLOCK_FRAMES = 1152 * 64;
const OPUS_BITRATE_BPS = 128_000;
const OPUS_ENCODE_HOP_FRAMES = 4800;
const EDGE_FRAMES_IGNORED = 2000;
const ALIGNED_RMS_CEILING = 0.006;
const FLAC_FIXTURES: [string, number][] = [
  ["stereo16", 2],
  ["mono24", 3],
];
const NOT_FLAC_BYTES = 4096;
const BYTE_BITS = 8;
const FLOAT_BIT_DEPTH = 32;

class MemoryWavSink implements WavSink {
  private _bytes = new Uint8Array(0);

  public write(bytes: Uint8Array, { at }: { at: number }) {
    if (at + bytes.length > this._bytes.length) {
      const grown = new Uint8Array(at + bytes.length);
      grown.set(this._bytes);
      this._bytes = grown;
    }
    this._bytes.set(bytes, at);
  }

  public toFile() {
    return new File([this._bytes.slice()], "decoded.wav");
  }
}

function buildSine(frames: number, hz: number, sampleRate: number) {
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    out[i] = TONE_AMPLITUDE * Math.sin((2 * Math.PI * hz * i) / sampleRate);
  }
  return out;
}

function concatBytes(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function interleaveToBytes(channels: Float32Array[]) {
  const frames = channels[0].length;
  const out = new Float32Array(frames * channels.length);
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels.length; c++) {
      out[i * channels.length + c] = channels[c][i];
    }
  }
  return new Uint8Array(out.buffer);
}

async function readEntireSource(source: PCMSourceFile) {
  return source.readInto(0, new Uint8Array(source.size));
}

function readDataAsChannels(bytes: Uint8Array, numberOfChannels: number) {
  const samples = new Float32Array(bytes.slice(WAV_HEADER_BYTES).buffer);
  const frames = samples.length / numberOfChannels;
  return Array.from({ length: numberOfChannels }, (_, c) => {
    const channel = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      channel[i] = samples[i * numberOfChannels + c];
    }
    return channel;
  });
}

function loadFixtureBytes(name: string) {
  return new Uint8Array(
    readFileSync(new URL(`./opfs/fixtures/${name}`, import.meta.url)),
  );
}

function readBytesFrom(bytes: Uint8Array) {
  return (offset: number, length: number) =>
    bytes.subarray(offset, offset + length);
}

function decodeIntegerWavToChannels(wav: Uint8Array) {
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let at = 12;
  let numberOfChannels = 0;
  let bitsPerSample = 0;
  while (String.fromCharCode(...wav.subarray(at, at + 4)) !== "data") {
    if (String.fromCharCode(...wav.subarray(at, at + 4)) === "fmt ") {
      numberOfChannels = view.getUint16(at + 10, true);
      bitsPerSample = view.getUint16(at + 22, true);
    }
    at += 8 + view.getUint32(at + 4, true);
  }
  const dataStart = at + 8;
  const bytesPerSample = bitsPerSample / BYTE_BITS;
  const frames =
    view.getUint32(at + 4, true) / (bytesPerSample * numberOfChannels);
  const scale = 1 / 2 ** (bitsPerSample - 1);
  return Array.from({ length: numberOfChannels }, (_, c) =>
    Float32Array.from({ length: frames }, (_, i) => {
      const offset = dataStart + (i * numberOfChannels + c) * bytesPerSample;
      const value =
        bytesPerSample === 2
          ? view.getInt16(offset, true)
          : (view.getInt8(offset + 2) << 16) | view.getUint16(offset, true);
      return value * scale;
    }),
  );
}

function createMemoryWriterFactory(sink: WavSink) {
  return (numberOfChannels: number, bitDepth?: PcmWavBitDepth) =>
    new PcmWavWriter(sink, numberOfChannels, bitDepth);
}

async function encodeChannelsToMp3File(channels: Float32Array[], name: string) {
  const encoder = await createEncoder(
    LameOptions.ok(MP3_SAMPLE_RATE, channels.length),
  );
  const parts: Uint8Array[] = [];
  try {
    for (let at = 0; at < channels[0].length; at += ENCODE_BLOCK_FRAMES) {
      parts.push(
        encoder.encode(
          channels.map((c) => c.subarray(at, at + ENCODE_BLOCK_FRAMES)),
        ),
      );
    }
    parts.push(encoder.flush());
  } finally {
    encoder.free();
  }
  return new File([concatBytes(parts) as Uint8Array<ArrayBuffer>], name);
}

async function encodeChannelsToOggOpusFile(channels: Float32Array[]) {
  const encoder = await createFileEncoder({
    ...OpusEncOptions.ok(OPUS_SAMPLE_RATE, channels.length),
    bitrateBps: OPUS_BITRATE_BPS,
  });
  const parts: Uint8Array[] = [];
  for (let at = 0; at < channels[0].length; at += OPUS_ENCODE_HOP_FRAMES) {
    parts.push(
      encoder.encode(
        channels.map((c) => c.subarray(at, at + OPUS_ENCODE_HOP_FRAMES)),
      ),
    );
  }
  parts.push(encoder.finish());
  encoder.free();
  return new File([concatBytes(parts) as Uint8Array<ArrayBuffer>], "take.opus");
}

async function decodeMp3InOneCall(file: File) {
  const decoder = new MPEGDecoder();
  await decoder.ready;
  try {
    return decoder.decode(new Uint8Array(await file.arrayBuffer()));
  } finally {
    decoder.free();
  }
}

function measureRmsDifferenceAwayFromEdges(a: Float32Array, b: Float32Array) {
  let sum = 0;
  let count = 0;
  for (let i = EDGE_FRAMES_IGNORED; i < a.length - EDGE_FRAMES_IGNORED; i++) {
    sum += (a[i] - b[i]) ** 2;
    count++;
  }
  return Math.sqrt(sum / count);
}

describe("OPFSFile", () => {
  function writeRampAcrossSmallBuffersAndOpenFile() {
    const sink = new MemoryWavSink();
    const left = Float32Array.from({ length: RAMP_FRAMES }, (_, i) => i);
    const right = Float32Array.from({ length: RAMP_FRAMES }, (_, i) => -i);
    const writer = new PcmWavWriter(
      sink,
      STEREO,
      FLOAT_BIT_DEPTH,
      SMALL_BUFFER_FRAMES,
    );
    writer.write([left.subarray(0, 30), right.subarray(0, 30)]);
    writer.write([left.subarray(30), right.subarray(30)]);
    writer.finish(RAMP_SAMPLE_RATE);
    const file = new OPFSFile(new File([], "ramp.mp3"), sink.toFile());
    return { file, samples: interleaveToBytes([left, right]) };
  }

  it("writes the header and every sample contiguously when writes straddle the buffer size", async () => {
    const { file, samples } = writeRampAcrossSmallBuffersAndOpenFile();
    const bytes = await file.readInto(
      0,
      new Uint8Array(file.size + OVERREAD_BYTES),
    );
    expect(file.size).toBe(WAV_HEADER_BYTES + RAMP_FRAMES * STEREO_FRAME_BYTES);
    expect(bytes.subarray(WAV_HEADER_BYTES)).toEqual(samples);
  });

  it("parses as a 32-bit float WAV with the written frame count", async () => {
    const { file } = writeRampAcrossSmallBuffersAndOpenFile();
    const info = await WaveFileInfo.fromSource(file);
    expect(info.isFloat).toBe(true);
    expect(info.sampleRate).toBe(RAMP_SAMPLE_RATE);
    expect(info.numberOfChannels).toBe(STEREO);
    expect(info.totalFrames).toBe(RAMP_FRAMES);
  });

  it("reports the original file size separately from the decoded size", () => {
    const original = new File([new Uint8Array(10)], "take.mp3");
    const file = new OPFSFile(
      original,
      new File([new Uint8Array(500)], "decoded.wav"),
    );
    expect(file.originalSize).toBe(10);
    expect(file.size).toBe(500);
    expect(file.formatLabel).toBe("MP3");
  });
});

describe("Mp3ToPcm", () => {
  it("stores samples identical to a whole-file mpg123 decode", async () => {
    const frames = MP3_SECONDS * MP3_SAMPLE_RATE;
    const mp3 = await encodeChannelsToMp3File(
      [
        buildSine(frames, LEFT_HZ, MP3_SAMPLE_RATE),
        buildSine(frames, RIGHT_HZ, MP3_SAMPLE_RATE),
      ],
      "stereo.mp3",
    );
    const reference = await decodeMp3InOneCall(mp3);
    const sink = new MemoryWavSink();
    await Mp3ToPcm.convert(mp3, createMemoryWriterFactory(sink));
    const file = new OPFSFile(mp3, sink.toFile());
    const info = await WaveFileInfo.fromSource(file);
    const stored = readDataAsChannels(await readEntireSource(file), STEREO);
    expect(info.sampleRate).toBe(MP3_SAMPLE_RATE);
    expect(info.totalFrames).toBe(reference.samplesDecoded);
    expect(stored[0]).toEqual(reference.channelData[0]);
    expect(stored[1]).toEqual(reference.channelData[1]);
  });

  it("stores a mono MP3 as one channel even though mpg123 decodes two", async () => {
    const frames = MP3_SECONDS * MP3_SAMPLE_RATE;
    const mp3 = await encodeChannelsToMp3File(
      [buildSine(frames, LEFT_HZ, MP3_SAMPLE_RATE)],
      "voice.mp3",
    );
    const reference = await decodeMp3InOneCall(mp3);
    const sink = new MemoryWavSink();
    await Mp3ToPcm.convert(mp3, createMemoryWriterFactory(sink));
    const file = new OPFSFile(mp3, sink.toFile());
    const info = await WaveFileInfo.fromSource(file);
    const stored = readDataAsChannels(await readEntireSource(file), 1);
    expect(info.numberOfChannels).toBe(1);
    expect(stored[0]).toEqual(reference.channelData[0]);
  });
});

describe("OpusToPcm", () => {
  it("stores exactly the encoded frame count, aligned with the input once pre-skip is removed", async () => {
    const frames = OPUS_SECONDS * OPUS_SAMPLE_RATE;
    const input = [
      buildSine(frames, LEFT_HZ, OPUS_SAMPLE_RATE),
      buildSine(frames, RIGHT_HZ, OPUS_SAMPLE_RATE),
    ];
    const opus = await encodeChannelsToOggOpusFile(input);
    const sink = new MemoryWavSink();
    await OpusToPcm.convert(opus, createMemoryWriterFactory(sink));
    const file = new OPFSFile(opus, sink.toFile());
    const info = await WaveFileInfo.fromSource(file);
    const stored = readDataAsChannels(await readEntireSource(file), STEREO);
    expect(info.sampleRate).toBe(OPUS_SAMPLE_RATE);
    expect(info.totalFrames).toBe(frames);
    expect(measureRmsDifferenceAwayFromEdges(stored[0], input[0])).toBeLessThan(
      ALIGNED_RMS_CEILING,
    );
    expect(measureRmsDifferenceAwayFromEdges(stored[1], input[1])).toBeLessThan(
      ALIGNED_RMS_CEILING,
    );
  });

  it("rejects an .ogg file that contains no Ogg packets", async () => {
    const notOpus = new File([new Uint8Array(0)], "empty.ogg");
    await expect(
      OpusToPcm.convert(
        notOpus,
        createMemoryWriterFactory(new MemoryWavSink()),
      ),
    ).rejects.toThrow();
  });
});

describe("FlacToPcm", () => {
  it.each(FLAC_FIXTURES)(
    "stores %s as integer PCM at its own depth with the same samples as ffmpeg's decode",
    async (name, bytesPerSample) => {
      const bytes = loadFixtureBytes(`${name}.flac`);
      const flac = new File([bytes], `${name}.flac`);
      const expected = decodeIntegerWavToChannels(
        loadFixtureBytes(`${name}.wav`),
      );
      const sink = new MemoryWavSink();
      await FlacToPcm.convert(
        flac,
        createMemoryWriterFactory(sink),
        undefined,
        readBytesFrom(bytes),
      );
      const file = new OPFSFile(flac, sink.toFile());
      const info = await WaveFileInfo.fromSource(file);
      const stored = decodeIntegerWavToChannels(await readEntireSource(file));
      expect(info.isFloat).toBe(false);
      expect(info.bytesPerSample).toBe(bytesPerSample);
      expect(info.numberOfChannels).toBe(expected.length);
      expect(info.totalFrames).toBe(expected[0].length);
      expected.forEach((channel, c) => expect(stored[c]).toEqual(channel));
      expect(file.formatLabel).toBe("FLAC");
    },
  );

  it("rejects a .flac file that contains no FLAC stream", async () => {
    const bytes = new Uint8Array(NOT_FLAC_BYTES).fill(7);
    await expect(
      FlacToPcm.convert(
        new File([bytes], "not.flac"),
        createMemoryWriterFactory(new MemoryWavSink()),
        undefined,
        readBytesFrom(bytes),
      ),
    ).rejects.toThrow();
  });
});
