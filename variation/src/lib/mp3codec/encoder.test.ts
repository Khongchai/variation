import { describe, expect, test } from "vitest";
import { createEncoder } from "./create";
import { LameOptions } from "./encoder";

describe("mp3 encoder frame geometry", () => {
  test.each([
    [44_100, 2, 1152],
    [48_000, 2, 1152],
    [32_000, 2, 1152],
    [24_000, 1, 576],
    [22_050, 1, 576],
    [16_000, 1, 576],
  ])("%i Hz out → %i granule(s)", async (outSampleRate, granules, frameSize) => {
    const encoder = await createEncoder({
      ...LameOptions.ok(44_100, 1),
      outSampleRate,
    });
    try {
      expect(encoder.outSampleRate).toBe(outSampleRate);
      expect(encoder.granules).toBe(granules);
      expect(encoder.frameSize).toBe(frameSize);
    } finally {
      encoder.free();
    }
  });
});
