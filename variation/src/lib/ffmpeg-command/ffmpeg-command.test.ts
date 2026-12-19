import { describe, expect, it } from "vitest";
import { LameOptions } from "@/lib/mp3codec/encoder";
import { LameMode, VbrMode } from "@/lib/mp3codec/types";
import {
  OPUS_AUTO,
  OpusBandwidth,
  OpusOptions,
  OpusSignal,
} from "@/lib/opuscodec/types";
import { FlacOptions } from "@/lib/flaccodec/options";
import { WavOptions } from "@/lib/wavcodec/types";
import { FfmpegCommand } from "./index";

const sourceSampleRate = 44_100;
const stereo = 2;
const sourceBytesPerSample = 2;
const inputName = "my track.wav";

describe("FfmpegCommand", () => {
  it("renders a constant bitrate joint stereo MP3 with LAME quality and lowpass", () => {
    const options: LameOptions = {
      ...LameOptions.ok(sourceSampleRate, stereo),
      bitRate: 128,
      quality: 2,
      lowpassFreq: 16_000,
    };
    const recipe = FfmpegCommand.for({ type: "mp3", options }, inputName);
    expect(recipe.command).toBe(
      'ffmpeg -i "my track.wav" -c:a libmp3lame -joint_stereo 1 -b:a 128k -compression_level 2 -cutoff 16000 "my track.mp3"',
    );
  });

  it("renders true VBR as a quality level and notes dropped bitrate bounds", () => {
    const options: LameOptions = {
      ...LameOptions.ok(sourceSampleRate, stereo),
      vbrMode: VbrMode.ON,
      vbrQuality: 2,
      vbrMinBitrate: 96,
      mode: LameMode.MONO,
    };
    const recipe = FfmpegCommand.for({ type: "mp3", options }, inputName);
    expect(recipe.command).toContain("-ac 1 -q:a 2");
    expect(recipe.command).not.toContain("-b:a");
    expect(recipe.notes.some((n) => n.includes("minimum and maximum"))).toBe(
      true,
    );
  });

  it("renders Opus constrained VBR with packet loss, FEC, frame size and bandwidth cutoff", () => {
    const options: OpusOptions = {
      ...OpusOptions.ok(sourceSampleRate, stereo),
      bitrateBps: 96_000,
      frameMs: 40,
      maxBandwidth: OpusBandwidth.WIDEBAND,
      loss: {
        generation: { genMode: "none", ratio: 0 },
        recovery: { expectedLossPercent: 10, recoveryMode: "FEC" },
      },
    };
    const recipe = FfmpegCommand.for({ type: "opus", options }, inputName);
    expect(recipe.command).toBe(
      'ffmpeg -i "my track.wav" -c:a libopus -b:a 96000 -vbr constrained -compression_level 9 -application audio -frame_duration 40 -cutoff 8000 -packet_loss 10 -fec 1 "my track.opus"',
    );
    expect(recipe.notes).toHaveLength(0);
  });

  it("notes what ffmpeg cannot reproduce for auto bitrate and a signal hint", () => {
    const options: OpusOptions = {
      ...OpusOptions.ok(sourceSampleRate, stereo),
      bitrateBps: OPUS_AUTO,
      signal: OpusSignal.MUSIC,
    };
    const recipe = FfmpegCommand.for({ type: "opus", options }, inputName);
    expect(recipe.command).not.toContain("-b:a");
    expect(recipe.notes.some((n) => n.includes("auto"))).toBe(true);
    expect(recipe.notes.some((n) => n.includes("signal hint"))).toBe(true);
  });

  it("renders a downsampled 8-bit mono WAV with TPDF dither", () => {
    const options: WavOptions = {
      ...WavOptions.ok(sourceSampleRate, stereo, sourceBytesPerSample),
      targetSampleRate: 22_050,
      bitDepth: 8,
      channels: "mono",
      dither: true,
    };
    const recipe = FfmpegCommand.for({ type: "wav", options }, inputName);
    expect(recipe.command).toBe(
      'ffmpeg -i "my track.wav" -ar 22050 -ac 1 -c:a pcm_u8 -af aresample=dither_method=triangular "my track-variation.wav"',
    );
  });

  it("renders an identity WAV as a plain PCM copy with no filters", () => {
    const options = WavOptions.ok(sourceSampleRate, stereo, sourceBytesPerSample);
    const recipe = FfmpegCommand.for({ type: "wav", options }, inputName);
    expect(recipe.command).toBe(
      'ffmpeg -i "my track.wav" -c:a pcm_s16le "my track-variation.wav"',
    );
    expect(recipe.notes).toHaveLength(0);
  });

  it("renders a 16-bit FLAC from a float source with TPDF dither and the compression level", () => {
    const options: FlacOptions = {
      ...FlacOptions.ok(sourceSampleRate, stereo, 4),
      bitDepth: 16,
      compressionLevel: 8,
    };
    const recipe = FfmpegCommand.for({ type: "flac", options }, inputName);
    expect(recipe.command).toBe(
      'ffmpeg -i "my track.wav" -c:a flac -compression_level 8 -sample_fmt s16 -af aresample=dither_method=triangular "my track.flac"',
    );
  });

  it("renders a 24-bit FLAC that keeps the source depth without dither", () => {
    const options = FlacOptions.ok(sourceSampleRate, stereo, 3);
    const recipe = FfmpegCommand.for({ type: "flac", options }, inputName);
    expect(recipe.command).toBe(
      'ffmpeg -i "my track.wav" -c:a flac -compression_level 5 -sample_fmt s32 -bits_per_raw_sample 24 "my track.flac"',
    );
  });

  it("notes that ffmpeg skips dither the user turned on at the source depth", () => {
    const options: FlacOptions = {
      ...FlacOptions.ok(sourceSampleRate, stereo, sourceBytesPerSample),
      dither: true,
    };
    const recipe = FfmpegCommand.for({ type: "flac", options }, inputName);
    expect(recipe.command).not.toContain("dither");
    expect(recipe.notes.some((n) => n.includes("lowers the bit depth"))).toBe(
      true,
    );
  });

  it("renames the output when it would overwrite an input that differs only in letter case", () => {
    const options = WavOptions.ok(sourceSampleRate, stereo, sourceBytesPerSample);
    const recipe = FfmpegCommand.for({ type: "wav", options }, "Take 3.WAV");
    expect(recipe.outputName).toBe("Take 3-variation.wav");
  });

  it("keeps the plain name when the codec changes the extension", () => {
    const options = LameOptions.ok(sourceSampleRate, stereo);
    const recipe = FfmpegCommand.for({ type: "mp3", options }, inputName);
    expect(recipe.outputName).toBe("my track.mp3");
  });
});
