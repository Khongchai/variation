import { InvalidChannelCount } from "@/lib/error";
import { describe, expect, test } from "vitest";
import { utils } from "./utils";

describe("Opus decoder utils test", () => {
  describe("Combine chunked array test", () => {
    test("Should combine chunked array correctly", () => {
      const channelCount = 2;
      const arr = [
        [new Float32Array([1, 2, 3]), new Float32Array([4, 4, 4])],
        [new Float32Array([9, 8, 7]), new Float32Array([5, 6, 7])],
      ];

      const combined = utils.combineChunkedArrays(arr, channelCount);
      expect(combined.length).toBe(2);
      const left = 0;
      const right = 1;
      expect(Array.from(combined[left])).toEqual([1, 2, 3, 9, 8, 7]);
      expect(Array.from(combined[right])).toEqual([4, 4, 4, 5, 6, 7]);
    });

    test("Should throw when some chunks contain invalid channel size", () => {
      const channelCount = 2;
      const arr = [
        [new Float32Array([1, 2, 3]), new Float32Array([4, 4, 4])],
        [new Float32Array([9, 8, 7])],
      ];

      expect(() => utils.combineChunkedArrays(arr, channelCount)).toThrow(
        InvalidChannelCount,
      );
    });
  });
});
