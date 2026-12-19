import { WavBitDepth, WavChannelMode, WavOptions } from "../wavcodec/types";

export type FlacBitDepth = 16 | 24;

export const FLAC_DEFAULT_COMPRESSION_LEVEL = 5;
export const FLAC_MAX_COMPRESSION_LEVEL = 8;

export type FlacOptions = {
  sampleRate: number;
  numChannels: number;
  sourceBitDepth: WavBitDepth;
  targetSampleRate: number;
  bitDepth: FlacBitDepth;
  channels: WavChannelMode;
  dither: boolean;
  compressionLevel: number;
};

export const FlacOptions = {
  // the source file can also be wav and wav has 8, 16, and 32 which flac does not support so
  // we need dithering check here.
  ok(sampleRate: number, numChannels: number, bytesPerSample = 2): FlacOptions {
    const sourceBitDepth = WavOptions.depthFromBytes(bytesPerSample);
    const bitDepth = FlacOptions.depthFor(sourceBitDepth);
    return {
      sampleRate,
      numChannels,
      sourceBitDepth,
      targetSampleRate: sampleRate,
      bitDepth,
      channels: "keep",
      dither: WavOptions.defaultDither(bitDepth, sourceBitDepth),
      compressionLevel: FLAC_DEFAULT_COMPRESSION_LEVEL,
    };
  },
  depthFor(sourceBitDepth: WavBitDepth): FlacBitDepth {
    return sourceBitDepth <= 16 ? 16 : 24;
  },
  toWavOptions(options: FlacOptions): WavOptions {
    return {
      sampleRate: options.sampleRate,
      numChannels: options.numChannels,
      sourceBitDepth: options.sourceBitDepth,
      targetSampleRate: options.targetSampleRate,
      bitDepth: options.bitDepth,
      channels: options.channels,
      dither: options.dither,
    };
  },
  outputChannels(options: FlacOptions) {
    return WavOptions.outputChannels(FlacOptions.toWavOptions(options));
  },
};
