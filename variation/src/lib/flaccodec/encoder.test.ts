import { FlacToPcm } from "@/lib/pcm-source-file/opfs/flac-to-pcm";
import {
  PcmWavWriter,
  WavSink,
} from "@/lib/pcm-source-file/opfs/pcm-wav-writer";
import { WavDecoder } from "@/lib/wavcodec/decoder";
import { WavEncoder } from "@/lib/wavcodec/encoder";
import { describe, expect, it } from "vitest";
import { FlacEncoder } from "./encoder";
import { FlacOptions } from "./options";

const SAMPLE_RATE = 44_100;
const HALF_SAMPLE_RATE = 22_050;
const FLOAT_SOURCE_BYTES = 4;
const FRAMES = 30_000;
const CHUNK_FRAMES = 4_410;
const TONE_AMPLITUDE = 0.6;
const LEFT_HZ = 440;
const RIGHT_HZ = 660;
const WAV_HEADER_BYTES = 44;
const STREAMINFO_START = 8;
const TOTAL_SAMPLES_OFFSET = STREAMINFO_START + 13;
const MD5_OFFSET = STREAMINFO_START + 18;
const MD5_BYTES = 16;
const RESAMPLE_TOLERANCE_FRAMES = 64;

class MemorySink implements WavSink {
  private _bytes = new Uint8Array(0);

  public write(bytes: Uint8Array, { at }: { at: number }) {
    if (at + bytes.length > this._bytes.length) {
      const grown = new Uint8Array(at + bytes.length);
      grown.set(this._bytes);
      this._bytes = grown;
    }
    this._bytes.set(bytes, at);
  }

  public get bytes() {
    return this._bytes;
  }
}

function buildTone(frames: number, hz: number) {
  return Float32Array.from(
    { length: frames },
    (_, i) => TONE_AMPLITUDE * Math.sin((2 * Math.PI * hz * i) / SAMPLE_RATE),
  );
}

function buildStereoTone() {
  return [buildTone(FRAMES, LEFT_HZ), buildTone(FRAMES, RIGHT_HZ)];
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

async function encodeInChunksToFlacBytes(
  options: FlacOptions,
  channels: Float32Array[],
) {
  const encoder = await FlacEncoder.create(options);
  const headerBytes = encoder.headerBytes;
  const parts: Uint8Array[] = [];
  for (let at = 0; at < channels[0].length; at += CHUNK_FRAMES) {
    parts.push(
      encoder.encode(channels.map((c) => c.slice(at, at + CHUNK_FRAMES))),
    );
  }
  const { data, header } = encoder.finish();
  encoder.free();
  return { headerBytes, header, bytes: concatBytes([header, ...parts, data]) };
}

async function decodeFlacBytesToChannels(bytes: Uint8Array) {
  const sink = new MemorySink();
  let numberOfChannels = 0;
  await FlacToPcm.convert(
    new File([bytes as Uint8Array<ArrayBuffer>], "encoded.flac"),
    (channels) => {
      numberOfChannels = channels;
      return new PcmWavWriter(sink, channels);
    },
    undefined,
    (offset, length) => bytes.subarray(offset, offset + length),
  );
  const samples = new Float32Array(sink.bytes.slice(WAV_HEADER_BYTES).buffer);
  const frames = samples.length / numberOfChannels;
  return Array.from({ length: numberOfChannels }, (_, c) =>
    Float32Array.from(
      { length: frames },
      (_, i) => samples[i * numberOfChannels + c],
    ),
  );
}

function quantizeLikeThePreview(
  options: FlacOptions,
  channels: Float32Array[],
) {
  const wav = FlacOptions.toWavOptions(options);
  return new WavDecoder(wav).decode(new WavEncoder(wav).encode(channels));
}

function readTotalSamples(header: Uint8Array) {
  const view = new DataView(header.buffer, header.byteOffset);
  return (
    (header[TOTAL_SAMPLES_OFFSET] & 0x0f) * 2 ** 32 +
    view.getUint32(TOTAL_SAMPLES_OFFSET + 1)
  );
}

function floatSourceOptions(patch: Partial<FlacOptions>): FlacOptions {
  return {
    ...FlacOptions.ok(SAMPLE_RATE, 2, FLOAT_SOURCE_BYTES),
    dither: false,
    ...patch,
  };
}

describe("FlacEncoder", () => {
  it.each<[16 | 24, "keep" | "mono"]>([
    [16, "keep"],
    [24, "keep"],
    [16, "mono"],
  ])(
    "decodes %i-bit %s output to exactly the samples the preview plays",
    async (bitDepth, channels) => {
      const options = floatSourceOptions({ bitDepth, channels });
      const source = buildStereoTone();
      const expected = quantizeLikeThePreview(options, source);
      const { bytes } = await encodeInChunksToFlacBytes(options, source);
      const decoded = await decodeFlacBytesToChannels(bytes);
      expect(decoded.length).toBe(FlacOptions.outputChannels(options));
      expect(decoded[0]).toEqual(expected[0]);
    },
  );

  it("fills in STREAMINFO after the last frame: total samples and the MD5 signature", async () => {
    const options = floatSourceOptions({ bitDepth: 16 });
    const { header, headerBytes } = await encodeInChunksToFlacBytes(
      options,
      buildStereoTone(),
    );
    expect(String.fromCharCode(...header.subarray(0, 4))).toBe("fLaC");
    expect(header.length).toBe(headerBytes);
    expect(readTotalSamples(header)).toBe(FRAMES);
    expect(
      header.subarray(MD5_OFFSET, MD5_OFFSET + MD5_BYTES).some((b) => b !== 0),
    ).toBe(true);
  });

  it("resamples to the target rate before encoding", async () => {
    const options = floatSourceOptions({
      bitDepth: 16,
      targetSampleRate: HALF_SAMPLE_RATE,
    });
    const { header } = await encodeInChunksToFlacBytes(
      options,
      buildStereoTone(),
    );
    expect(Math.abs(readTotalSamples(header) - FRAMES / 2)).toBeLessThanOrEqual(
      RESAMPLE_TOLERANCE_FRAMES,
    );
  });

  it("decodes to the same samples at every compression level, smaller at the highest", async () => {
    const source = buildStereoTone();
    const fastest = await encodeInChunksToFlacBytes(
      floatSourceOptions({ bitDepth: 16, compressionLevel: 0 }),
      source,
    );
    const smallest = await encodeInChunksToFlacBytes(
      floatSourceOptions({ bitDepth: 16, compressionLevel: 8 }),
      source,
    );
    expect(smallest.bytes.length).toBeLessThan(fastest.bytes.length);
    expect(await decodeFlacBytesToChannels(smallest.bytes)).toEqual(
      await decodeFlacBytesToChannels(fastest.bytes),
    );
  });
});
