import { describe, expect, it } from "vitest";
import { resampler, SincResampler } from "./index";

const SR = 44100;

function sine(frames: number, hz: number, amp = 0.5, start = 0) {
  const out = new Float32Array(frames);
  for (let i = 0; i < frames; i++) {
    out[i] = amp * Math.sin((2 * Math.PI * hz * (start + i)) / SR);
  }
  return out;
}

function rms(x: Float32Array, from = 0, to = x.length) {
  let sum = 0;
  for (let i = from; i < to; i++) sum += x[i] * x[i];
  return Math.sqrt(sum / (to - from));
}

function maxAbsDiff(a: Float32Array, b: Float32Array) {
  let max = 0;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    max = Math.max(max, Math.abs(a[i] - b[i]));
  }
  return max;
}

function concat(pieces: Float32Array[][]): Float32Array {
  const total = pieces.reduce((n, p) => n + p[0].length, 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const p of pieces) {
    out.set(p[0], offset);
    offset += p[0].length;
  }
  return out;
}

describe("SincResampler", () => {
  it("produces the same output whether fed in chunks or in one piece", () => {
    const input = sine(4096 * 8, 440);
    const whole = SincResampler.create(SR, 8000, 1).process([input])[0];
    const chunked = SincResampler.create(SR, 8000, 1);
    const pieces: Float32Array[][] = [];
    for (let s = 0; s < input.length; s += 4096) {
      pieces.push(chunked.process([input.subarray(s, s + 4096)]));
    }
    const joined = concat(pieces);
    expect(joined.length).toBe(whole.length);
    expect(maxAbsDiff(joined, whole)).toBeLessThan(1e-6);
  });

  it("has no seam jumps after a down-and-up round trip, unlike linear", () => {
    const input = sine(4096 * 10, 440);
    const down = SincResampler.create(SR, 8000, 1);
    const up = SincResampler.create(8000, SR, 1);
    const pieces: Float32Array[][] = [];
    for (let s = 0; s < input.length; s += 4096) {
      pieces.push(up.process(down.process([input.subarray(s, s + 4096)])));
    }
    const out = concat(pieces);
    const linearOut = concat(
      Array.from({ length: 10 }, (_, i) =>
        resampler.linear(
          resampler.linear(
            [input.subarray(i * 4096, (i + 1) * 4096)],
            8000 / SR,
          ),
          SR / 8000,
        ),
      ),
    );
    const maxStep = (x: Float32Array) => {
      let m = 0;
      for (let i = 1000; i < x.length; i++)
        m = Math.max(m, Math.abs(x[i] - x[i - 1]));
      return m;
    };
    const cleanSlope = (0.5 * 2 * Math.PI * 440) / SR;
    expect(maxStep(out)).toBeLessThan(cleanSlope * 1.1);
    expect(maxStep(linearOut)).toBeGreaterThan(cleanSlope * 3);
  });

  it("removes content above the new Nyquist instead of aliasing it", () => {
    const frames = SR;
    const low = sine(frames, 440);
    const high = sine(frames, 10000);
    const mixed = new Float32Array(frames).map((_, i) => low[i] + high[i]);
    const sinc = SincResampler.create(SR, 8000, 1).process([mixed])[0];
    const linear = resampler.linear([mixed], 8000 / SR)[0];
    const lowOnly = rms(low);
    expect(Math.abs(rms(sinc, 500) - lowOnly) / lowOnly).toBeLessThan(0.03);
    expect(rms(linear, 500)).toBeGreaterThan(lowOnly * 1.2);
  });

  it("preserves level and length within the filter's delay", () => {
    const input = sine(SR, 1000);
    const r = SincResampler.create(SR, 22050, 1);
    const out = r.process([input])[0];
    const expected = Math.round((SR - r.latencyInputSamples) / 2);
    expect(Math.abs(out.length - expected)).toBeLessThanOrEqual(1);
    expect(Math.abs(rms(out, 200) - rms(input)) / rms(input)).toBeLessThan(
      0.02,
    );
    const tail = r.flush()[0];
    expect(tail.length).toBeGreaterThan(0);
  });
});
