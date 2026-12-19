import { InvalidChannelCount } from "@/lib/error";

export const utils = {
  combineChunkedArrays(
    // Assume all decodeds[channel] have same length
    decodeds: Array<Float32Array[]>,
    channelCount: number,
  ): Float32Array[] {
    if (decodeds.some((x) => x.length !== channelCount)) {
      throw new InvalidChannelCount();
    }
    const channelLength = decodeds.reduce((a, b) => a + b[0].length, 0);
    const combinedOut = Array.from(
      { length: channelCount },
      () => new Float32Array(channelLength),
    );
    for (let channel = 0; channel < channelCount; channel++) {
      let done = 0;
      for (let i = 0; i < decodeds.length; i++) {
        combinedOut[channel].set(decodeds[i][channel], done);
        done += decodeds[i][channel].length;
      }
    }
    return combinedOut;
  },
};
