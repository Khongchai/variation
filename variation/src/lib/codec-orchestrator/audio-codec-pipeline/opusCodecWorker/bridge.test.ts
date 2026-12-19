import { OpusOptions } from "@/lib/opuscodec/types";
import { describe, expect, test } from "vitest";
import { click } from "../../fixtures/click";
import { OpusCodecWorkerBridge } from "./bridge";

describe("mp3 bridge test", () => {
  test.only.each([OpusOptions.ok(44_100, 1), OpusOptions.ok(48_000, 1)])(
    "Silence removal %p",
    async (options: OpusOptions) => {
      const bridge = await OpusCodecWorkerBridge.create(options);
      const fixtures = new Float32Array(Object.values(click));
      expect(fixtures[0]).not.toBe(0);
      const result = await bridge.encodeDecode([fixtures]);
      expect(result[0][0]).not.toBe(0);
    },
  );

  test.each([OpusOptions.ok(44_100, 1), OpusOptions.ok(44_100, 2)])(
    "Channel mapping",
    async (options: OpusOptions) => {
      const bridge = await OpusCodecWorkerBridge.create(options);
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
