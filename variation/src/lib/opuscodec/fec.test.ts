import { describe, expect, it } from "vitest";
import { createEncoderAndDecoder } from "./create";
import {
  OpusApplication,
  OpusOptions,
  OpusRecoveryMode,
  OpusSignal,
} from "./types";

const SAMPLE_RATE = 48000;
const FRAMES = 12;
const LOST = 6;

function options(recoveryMode: OpusRecoveryMode): OpusOptions {
  return {
    ...OpusOptions.ok(SAMPLE_RATE, 1),
    application: OpusApplication.OPUS_APPLICATION_VOIP,
    bitrateBps: 24000,
    signal: OpusSignal.VOICE,
    loss: {
      generation: { genMode: "none", ratio: 0 },
      recovery: { expectedLossPercent: 20, recoveryMode },
    },
  };
}

function voiceLike(frameSize: number, frameIndex: number) {
  const out = new Float32Array(frameSize);
  for (let i = 0; i < frameSize; i++) {
    const t = (frameIndex * frameSize + i) / SAMPLE_RATE;
    const f0 = 140 + 20 * Math.sin(2 * Math.PI * 1.3 * t);
    out[i] =
      0.4 * Math.sin(2 * Math.PI * f0 * t) +
      0.2 * Math.sin(2 * Math.PI * 2 * f0 * t) +
      0.1 * Math.sin(2 * Math.PI * 3 * f0 * t);
  }
  return out;
}

async function encodeAll() {
  const { encoder, decoder } = await createEncoderAndDecoder(options("FEC"));
  const packets: Uint8Array[] = [];
  for (let f = 0; f < FRAMES; f++) {
    packets.push(encoder.encode([voiceLike(encoder.frameSize, f)]).slice());
  }
  decoder.free();
  return { packets, frameSize: encoder.frameSize };
}

async function decodeAll(
  packets: Uint8Array[],
  recoveryMode: OpusRecoveryMode,
) {
  const { encoder, decoder } = await createEncoderAndDecoder(
    options(recoveryMode),
  );
  const lengths: number[] = [];
  const frames: Float32Array[] = [];
  for (let f = 0; f < FRAMES; f++) {
    const out = decoder.decode(f === LOST ? undefined : packets[f])[0];
    lengths.push(out.length);
    frames.push(out);
  }
  decoder.free();
  void encoder;
  return { lengths, frames };
}

function maxAbsDiff(a: Float32Array, b: Float32Array) {
  let max = 0;
  for (let i = 0; i < a.length; i++) max = Math.max(max, Math.abs(a[i] - b[i]));
  return max;
}

describe("in-band FEC decoding", () => {
  it("defers the lost frame and emits it with the next packet", async () => {
    const { packets, frameSize } = await encodeAll();
    const fec = await decodeAll(packets, "FEC");
    expect(fec.lengths[LOST]).toBe(0);
    expect(fec.lengths[LOST + 1]).toBe(2 * frameSize);
    expect(fec.lengths.reduce((a, b) => a + b, 0)).toBe(FRAMES * frameSize);
  });

  it("keeps one frame per packet in PLC mode", async () => {
    const { packets, frameSize } = await encodeAll();
    const plc = await decodeAll(packets, "PLC");
    expect(plc.lengths.every((n) => n === frameSize)).toBe(true);
  });

  it("recovers the lost frame from LBRR rather than concealing it", async () => {
    const { packets, frameSize } = await encodeAll();
    const fec = await decodeAll(packets, "FEC");
    const plc = await decodeAll(packets, "PLC");
    const recovered = fec.frames[LOST + 1].subarray(0, frameSize);
    const concealed = plc.frames[LOST];
    expect(maxAbsDiff(recovered, concealed)).toBeGreaterThan(0.01);
    let energy = 0;
    for (const x of recovered) energy += x * x;
    expect(energy / frameSize).toBeGreaterThan(1e-4);
  });
});
