import { describe, expect, it } from "vitest";
import { FlacOptions } from "@/lib/flaccodec/options";
import { WavDecoder } from "./decoder";
import { WavEncoder } from "./encoder";
import { WavBitDepth, WavOptions } from "./types";
import { wavHeader } from "./wav-header";

const OVER_FULL_SCALE = 1.5;
const FLOAT_BYTES_PER_SAMPLE = 4;
const WAV_FORMAT_TAG_OFFSET = 20;
const WAV_FORMAT_PCM = 1;
const WAV_FORMAT_IEEE_FLOAT = 3;

function tone(frames: number, phase = 0) {
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    out[i] = 0.8 * Math.sin((2 * Math.PI * 440 * i) / 44100 + phase);
  }
  return out;
}

function maxAbsDiff(a: Float32Array, b: Float32Array) {
  if (b.length !== a.length) {
    throw new Error("Mismatch float32 length");
  }
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
  return max;
}

function options(patch: Partial<WavOptions>): WavOptions {
  return { ...WavOptions.ok(44100, 2, 2), dither: false, ...patch };
}

describe("wav codec", () => {
  it.each<[WavBitDepth, number]>([
    [8, 1 / 128],
    [16, 1 / 32768],
    [24, 1 / 8388608],
  ])("round-trips %i-bit within one step", (bitDepth, step) => {
    const opt = options({ bitDepth });
    const input = [tone(1000), tone(1000, 1)];
    const bytes = new WavEncoder(opt).encode(input);
    expect(bytes.length).toBe(1000 * 2 * (bitDepth / 8));
    const output = new WavDecoder(opt).decode(bytes);
    expect(output.length).toBe(2);
    expect(maxAbsDiff(input[0], output[0])).toBeLessThanOrEqual(step * 1.01);
    expect(maxAbsDiff(input[1], output[1])).toBeLessThanOrEqual(step * 1.01);
  });

  it("8-bit is audibly coarser than 16-bit", () => {
    const input = [tone(1000), tone(1000)];
    const coarse = new WavDecoder(options({ bitDepth: 8 })).decode(
      new WavEncoder(options({ bitDepth: 8 })).encode(input),
    );
    const fine = new WavDecoder(options({ bitDepth: 16 })).decode(
      new WavEncoder(options({ bitDepth: 16 })).encode(input),
    );
    expect(maxAbsDiff(input[0], coarse[0])).toBeGreaterThan(
      maxAbsDiff(input[0], fine[0]) * 50,
    );
  });

  it("downmixes to mono and hands back the source channel count", () => {
    const opt = options({ channels: "mono", bitDepth: 16 });
    const left = tone(500);
    const right = new Float32Array(500);
    const bytes = new WavEncoder(opt).encode([left, right]);
    expect(bytes.length).toBe(500 * 2);
    const output = new WavDecoder(opt).decode(bytes);
    expect(output.length).toBe(2);
    expect(maxAbsDiff(output[0], output[1])).toBe(0);
    const half = left.map((x) => x / 2);
    expect(maxAbsDiff(output[0], half)).toBeLessThan(1 / 16384);
  });

  it("dither spreads quantization instead of freezing tiny signals to zero", () => {
    const quiet = new Float32Array(4000).fill(0.3 / 128);
    const silent = new WavDecoder(options({ bitDepth: 8 })).decode(
      new WavEncoder(options({ bitDepth: 8 })).encode([quiet, quiet]),
    );
    const dithered = new WavDecoder(
      options({ bitDepth: 8, dither: true }),
    ).decode(
      new WavEncoder(options({ bitDepth: 8, dither: true })).encode([
        quiet,
        quiet,
      ]),
    );
    const mean = (x: Float32Array) => x.reduce((a, b) => a + b, 0) / x.length;
    expect(mean(silent[0])).toBe(0);
    expect(Math.abs(mean(dithered[0]) - 0.3 / 128)).toBeLessThan(0.15 / 128);
  });

  it("dithers at the source depth when asked", () => {
    const steps = Float32Array.from(
      { length: 4000 },
      (_, i) => (i - 2000) / 32768,
    );
    const opt = options({ bitDepth: 16, dither: true });
    const output = new WavDecoder(opt).decode(
      new WavEncoder(opt).encode([steps, steps]),
    );
    expect(output[0]).not.toEqual(steps);
    expect(maxAbsDiff(output[0], steps)).toBeLessThanOrEqual(1 / 32768);
  });

  it("defaults dither on only when the default output lowers the bit depth", () => {
    expect(WavOptions.ok(44100, 2, 2).dither).toBe(false);
    expect(WavOptions.ok(44100, 2, FLOAT_BYTES_PER_SAMPLE).dither).toBe(false);
    expect(FlacOptions.ok(44100, 2, 2).dither).toBe(false);
    expect(FlacOptions.ok(44100, 2, 3).dither).toBe(false);
    expect(FlacOptions.ok(44100, 2, FLOAT_BYTES_PER_SAMPLE).dither).toBe(true);
  });

  it("resets dither to the default only when the bit depth changes", () => {
    const manual: WavOptions = { ...WavOptions.ok(44100, 2, 3), dither: true };
    const reduced: WavOptions = { ...manual, bitDepth: 16 };
    expect(WavOptions.withBitDepth(manual, 24)).toBe(manual);
    expect(WavOptions.withBitDepth(manual, 16).dither).toBe(true);
    expect(WavOptions.withBitDepth(reduced, 24).dither).toBe(false);
  });

  it("round-trips 32-bit float samples exactly, including peaks above full scale", () => {
    const opt = options({ bitDepth: 32, dither: true });
    const loud = tone(1000).map((x) => x * OVER_FULL_SCALE);
    const input = [loud, tone(1000, 1)];
    const bytes = new WavEncoder(opt).encode(input);
    expect(bytes.length).toBe(1000 * 2 * FLOAT_BYTES_PER_SAMPLE);
    const output = new WavDecoder(opt).decode(bytes);
    expect(maxAbsDiff(input[0], output[0])).toBe(0);
    expect(maxAbsDiff(input[1], output[1])).toBe(0);
  });

  it("marks 32-bit output as IEEE float and integer depths as PCM in the header", () => {
    const formatTagOf = (bitDepth: WavBitDepth) =>
      new DataView(wavHeader(1000, 44100, 2, bitDepth).buffer).getUint16(
        WAV_FORMAT_TAG_OFFSET,
        true,
      );
    expect(formatTagOf(32)).toBe(WAV_FORMAT_IEEE_FLOAT);
    expect(formatTagOf(24)).toBe(WAV_FORMAT_PCM);
  });

  it("reads a 4-byte source as 32-bit", () => {
    expect(WavOptions.depthFromBytes(FLOAT_BYTES_PER_SAMPLE)).toBe(32);
    expect(WavOptions.ok(44100, 2, FLOAT_BYTES_PER_SAMPLE).bitDepth).toBe(32);
  });

  it("writes a canonical 44-byte header", () => {
    const header = wavHeader(1000, 22050, 1, 8);
    const view = new DataView(header.buffer);
    expect(String.fromCharCode(...header.subarray(0, 4))).toBe("RIFF");
    expect(view.getUint32(4, true)).toBe(36 + 1000);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(22050);
    expect(view.getUint32(28, true)).toBe(22050);
    expect(view.getUint16(34, true)).toBe(8);
    expect(view.getUint32(40, true)).toBe(1000);
  });

  it("estimates size exactly from the format", () => {
    const opt = options({
      targetSampleRate: 22050,
      bitDepth: 8,
      channels: "mono",
    });
    expect(WavOptions.estimateBytes(opt, 44100)).toBe(44 + 22050);
    expect(WavOptions.isIdentity(opt)).toBe(false);
    expect(WavOptions.isIdentity(WavOptions.ok(44100, 2, 2))).toBe(true);
  });
});
