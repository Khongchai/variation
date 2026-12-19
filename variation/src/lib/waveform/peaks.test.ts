import { describe, expect, it } from "vitest";
import { PeakBuilder } from "./peaks";
import { WaveFormat } from "./wave-format";

function wav16(samples: Int16Array, channels: number, sampleRate: number) {
  const dataBytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);
  const tag = (offset: number, text: string) => {
    for (let i = 0; i < 4; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  tag(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  tag(8, "WAVE");
  tag(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  tag(36, "data");
  view.setUint32(40, dataBytes, true);
  new Int16Array(buffer, 44).set(samples);
  return new Uint8Array(buffer);
}

describe("WaveFormat", () => {
  it("parses a 16-bit stereo header", () => {
    const format = WaveFormat.parse(wav16(new Int16Array(8), 2, 44100));
    expect(format.channels).toBe(2);
    expect(format.sampleRate).toBe(44100);
    expect(format.bitsPerSample).toBe(16);
    expect(format.isFloat).toBe(false);
    expect(format.dataOffset).toBe(44);
    expect(format.totalFrames).toBe(4);
  });
});

describe("PeakBuilder", () => {
  it("tracks min and max per bin averaged across channels", () => {
    const frames = [
      [1000, 3000],
      [-2000, -4000],
      [500, 500],
      [8000, 8000],
    ];
    const samples = new Int16Array(frames.flat());
    const bytes = wav16(samples, 2, 48000);
    const format = WaveFormat.parse(bytes);
    const builder = new PeakBuilder(format, 2);
    builder.push(bytes.subarray(format.dataOffset));
    const peaks = builder.finish();
    expect(peaks.binCount).toBe(2);
    expect(peaks.max[0]).toBeCloseTo(2000 / 32768, 6);
    expect(peaks.min[0]).toBeCloseTo(-3000 / 32768, 6);
    expect(peaks.max[1]).toBeCloseTo(8000 / 32768, 6);
    expect(peaks.min[1]).toBeCloseTo(500 / 32768, 6);
  });

  it("gives identical peaks regardless of how the bytes are sliced", () => {
    const samples = new Int16Array(3001);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = Math.round(20000 * Math.sin(i * 0.05));
    }
    const bytes = wav16(samples, 1, 48000);
    const format = WaveFormat.parse(bytes);
    const data = bytes.subarray(format.dataOffset);

    const whole = new PeakBuilder(format, 50);
    whole.push(data);
    const expected = whole.finish();

    const sliced = new PeakBuilder(format, 50);
    for (let offset = 0; offset < data.length; offset += 777) {
      sliced.push(data.subarray(offset, Math.min(data.length, offset + 777)));
    }
    const actual = sliced.finish();

    expect(actual.binCount).toBe(expected.binCount);
    expect(Array.from(actual.max)).toEqual(Array.from(expected.max));
    expect(Array.from(actual.min)).toEqual(Array.from(expected.min));
    expect(actual.binCount).toBe(Math.ceil(3001 / 50));
  });
});
