export type WavBitDepth = 8 | 16 | 24 | 32;

export type WavChannelMode = "keep" | "mono";

export const WAV_HEADER_BYTES = 44;

export type WavQualityKey = `${number}/${number}`;

export type WavOptions = {
  sampleRate: number;
  numChannels: number;
  sourceBitDepth: WavBitDepth;
  targetSampleRate: number;
  bitDepth: WavBitDepth;
  channels: WavChannelMode;
  dither: boolean;
};

export const WavOptions = {
  ok(sampleRate: number, numChannels: number, bytesPerSample = 2): WavOptions {
    const sourceBitDepth = WavOptions.depthFromBytes(bytesPerSample);
    return {
      sampleRate,
      numChannels,
      sourceBitDepth,
      targetSampleRate: sampleRate,
      bitDepth: sourceBitDepth,
      channels: "keep",
      dither: false,
    };
  },
  defaultDither(bitDepth: WavBitDepth, sourceBitDepth: WavBitDepth) {
    return bitDepth < sourceBitDepth;
  },
  withBitDepth<
    T extends {
      bitDepth: WavBitDepth;
      sourceBitDepth: WavBitDepth;
      dither: boolean;
    },
  >(options: T, bitDepth: T["bitDepth"]): T {
    if (bitDepth === options.bitDepth) return options;
    return {
      ...options,
      bitDepth,
      dither: WavOptions.defaultDither(bitDepth, options.sourceBitDepth),
    };
  },
  depthFromBytes(bytesPerSample: number): WavBitDepth {
    if (bytesPerSample <= 1) return 8;
    if (bytesPerSample === 2) return 16;
    if (bytesPerSample === 3) return 24;
    return 32;
  },
  isFloat(bitDepth: WavBitDepth) {
    return bitDepth === 32;
  },
  outputChannels(options: WavOptions) {
    return options.channels === "mono" ? 1 : options.numChannels;
  },
  isIdentity(options: WavOptions) {
    return (
      options.targetSampleRate === options.sampleRate &&
      options.bitDepth === options.sourceBitDepth &&
      options.channels === "keep"
    );
  },
  estimateBytes(options: WavOptions, totalFrames: number) {
    const frames = Math.floor(
      totalFrames * (options.targetSampleRate / options.sampleRate),
    );
    const blockAlign =
      WavOptions.outputChannels(options) * (options.bitDepth / 8);
    return WAV_HEADER_BYTES + frames * blockAlign;
  },
};
