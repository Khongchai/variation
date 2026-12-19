export const audioUtils = {
  secondToSample(second: number, sampleRate: number) {
    return Math.floor(second * sampleRate);
  },
};
