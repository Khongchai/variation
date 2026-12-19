import { describe, expect, test } from "vitest";
import { resampler } from ".";

describe("Resampler test", () => {
  test.each([
    {
      from: [1, 2],
      to: 4 / 1,
      result: [1, 1.25, 1.5, 1.75, 2, 2, 2, 2],
    },
    // No resampling
    {
      from: [1, 2, 3],
      to: 1,
      result: [1, 2, 3],
    },

    // Upsample by 2x
    {
      from: [1, 2, 3],
      to: 2 / 1,
      result: [1, 1.5, 2, 2.5, 3, 3],
    },

    // Upsample by 3x
    {
      from: [1, 2],
      to: 3 / 1,
      result: [1, 1.3333333333, 1.6666666667, 2, 2, 2],
    },

    // // Downsample by 2x
    {
      from: [1, 2, 3, 4],
      to: 1 / 2,
      result: [1, 3],
    },
  ])("Linear up sampling %p", ({ from, to, result }) => {
    const out = resampler.linear([new Float32Array(from)], to);
    expect(out.length).toBe(1);
    expect(out[0].length).toBe(result.length);
    expect(out[0]).toEqual(new Float32Array(result));
  });
});
