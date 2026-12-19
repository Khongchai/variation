import { LameOptions } from "@/lib/mp3codec/encoder";
import { describe, expect, test } from "vitest";
import { click } from "../../fixtures/click";
import { Mp3CodecWorkerBridge } from "./bridge";

describe("mp3 bridge test", () => {
  test.each([LameOptions.ok(44_100, 1), LameOptions.ok(48_000, 1)])(
    "Silence removal %p",
    async (options: LameOptions) => {
      const bridge = await Mp3CodecWorkerBridge.create(options);
      const fixtures = new Float32Array(Object.values(click));
      expect(fixtures[0]).not.toBe(0);
      const result = await bridge.encodeDecode([fixtures]);
      expect(result[0][0]).not.toBe(0);
    },
  );

  test.each([LameOptions.ok(44_100, 1), LameOptions.ok(44_100, 2)])(
    "Channel mapping",
    async (options: LameOptions) => {
      const bridge = await Mp3CodecWorkerBridge.create(options);
      const result = await bridge.encodeDecode(
        Array.from(
          { length: options.numChannels },
          () => new Float32Array([1, -1, 1, -1]),
        ),
      );
      expect(result.length).toBe(options.numChannels);
    },
  );
});
