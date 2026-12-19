import { LossGenMode } from "@/lib/codec-orchestrator/audio-codec-pipeline/opusCodecWorker/loss-generator";
import { LameMode, VbrMode } from "@/lib/mp3codec/types";
import {
  OPUS_AUTO,
  OpusApplication,
  OpusBandwidth,
  OpusBitrateMode,
  OpusForceChannels,
  OPUS_FRAME_MS_OPTIONS,
  OpusFrameMs,
  OpusRecoveryMode,
  OpusSignal,
} from "@/lib/opuscodec/types";
import { FlacBitDepth } from "@/lib/flaccodec/options";
import { WavBitDepth, WavChannelMode } from "@/lib/wavcodec/types";
import { Preset } from "../common/controls";

export type CodecKind = "mp3" | "opus" | "wav" | "flac";

export const CODEC_MODES: Preset<CodecKind>[] = [
  { label: "MP3", value: "mp3" },
  { label: "Opus", value: "opus" },
  { label: "WAV", value: "wav" },
  { label: "FLAC", value: "flac" },
];

export const MP3_BITRATE_PRESETS: Preset<number>[] = [
  64, 96, 128, 160, 192, 256, 320,
].map((b) => ({ label: `${b}`, value: b }));

export const MP3_VBR_MODES: Preset<VbrMode>[] = [
  { label: "CBR", value: VbrMode.OFF, hint: "constant — exact bitrate & size" },
  {
    label: "ABR",
    value: VbrMode.ABR,
    hint: "average — bitrate is the mean target",
  },
  {
    label: "VBR",
    value: VbrMode.ON,
    hint: "quality-targeted — bitrate ignored, V level drives size",
  },
];

export const MP3_CHANNEL_MODES: Preset<LameMode>[] = [
  { label: "Joint", value: LameMode.JOINT_STEREO },
  { label: "Stereo", value: LameMode.STEREO },
  { label: "Mono", value: LameMode.MONO },
];

export const MP3_LOWPASS_PRESETS: Preset<number>[] = [
  { label: "Auto", value: 0 },
  { label: "12k", value: 12000 },
  { label: "15k", value: 15000 },
  { label: "16k", value: 16000 },
  { label: "18k", value: 18000 },
  { label: "20k", value: 20000 },
  { label: "Off", value: -1 },
];

export const MP3_HIGHPASS_PRESETS: Preset<number>[] = [
  { label: "Off", value: -1 },
  { label: "30", value: 30 },
  { label: "50", value: 50 },
  { label: "80", value: 80 },
  { label: "100", value: 100 },
];

export const MP3_VBR_MIN_PRESETS: Preset<number>[] = [
  { label: "Off", value: 0 },
  { label: "64", value: 64 },
  { label: "96", value: 96 },
  { label: "128", value: 128 },
  { label: "160", value: 160 },
];

export const MP3_VBR_MAX_PRESETS: Preset<number>[] = [
  { label: "Off", value: 0 },
  { label: "128", value: 128 },
  { label: "192", value: 192 },
  { label: "256", value: 256 },
  { label: "320", value: 320 },
];

export const MP3_RESERVOIR_MODES: Preset<boolean>[] = [
  { label: "On", value: false },
  { label: "Off", value: true },
];

export const OPUS_BITRATE_PRESETS: Preset<number>[] = [
  { label: "Auto", value: OPUS_AUTO },
  ...[12, 24, 32, 48, 64, 96, 128, 192, 256].map((kbps) => ({
    label: `${kbps}`,
    value: kbps * 1000,
  })),
];

export const OPUS_BITRATE_MODES: Preset<OpusBitrateMode>[] = [
  {
    label: "VBR",
    value: "vbr",
    hint: "unconstrained — quality first, bitrate floats freely",
  },
  {
    label: "CVBR",
    value: "cvbr",
    hint: "constrained — stays close to the target (libopus default)",
  },
  { label: "CBR", value: "cbr", hint: "constant — every packet the same size" },
];

export const OPUS_BANDWIDTHS: Preset<OpusBandwidth>[] = [
  { label: "NB 4k", value: OpusBandwidth.NARROWBAND },
  { label: "MB 6k", value: OpusBandwidth.MEDIUMBAND },
  { label: "WB 8k", value: OpusBandwidth.WIDEBAND },
  { label: "SWB 12k", value: OpusBandwidth.SUPERWIDEBAND },
  { label: "FB 20k", value: OpusBandwidth.FULLBAND },
];

export const OPUS_BANDWIDTH_HZ: Record<OpusBandwidth, number> = {
  [OpusBandwidth.NARROWBAND]: 4000,
  [OpusBandwidth.MEDIUMBAND]: 6000,
  [OpusBandwidth.WIDEBAND]: 8000,
  [OpusBandwidth.SUPERWIDEBAND]: 12000,
  [OpusBandwidth.FULLBAND]: 20000,
};

export const OPUS_SIGNALS: Preset<OpusSignal>[] = [
  { label: "Auto", value: OpusSignal.AUTO },
  { label: "Voice", value: OpusSignal.VOICE },
  { label: "Music", value: OpusSignal.MUSIC },
];

export const OPUS_APPLICATIONS: Preset<OpusApplication>[] = [
  { label: "Audio", value: OpusApplication.OPUS_APPLICATION_AUDIO },
  { label: "VoIP", value: OpusApplication.OPUS_APPLICATION_VOIP },
  {
    label: "Low delay",
    value: OpusApplication.OPUS_APPLICATION_RESTRICTED_LOWDELAY,
  },
];

export const OPUS_CHANNEL_MODES: Preset<OpusForceChannels>[] = [
  { label: "Auto", value: OPUS_AUTO },
  { label: "Mono", value: 1 },
  { label: "Stereo", value: 2 },
];

export const OPUS_LOSS_MODES: Preset<LossGenMode>[] = [
  { label: "Off", value: "none", hint: "every packet arrives" },
  {
    label: "Random",
    value: "random",
    hint: "each packet is dropped independently with the given probability",
  },
  {
    label: "Bursty",
    value: "burst",
    hint: "libopus's neural loss model, trained on real network traces; losses cluster into outages",
  },
];

export const OPUS_FRAME_MS_PRESETS: Preset<OpusFrameMs>[] =
  OPUS_FRAME_MS_OPTIONS.map((ms) => ({ label: `${ms}`, value: ms }));

export const OPUS_LOSS_RATE_PRESETS: Preset<number>[] = [
  1, 5, 10, 20, 30, 50,
].map((percent) => ({ label: `${percent}%`, value: percent / 100 }));

export const OPUS_RECOVERY_MODES: Preset<OpusRecoveryMode>[] = [
  {
    label: "PLC",
    value: "PLC",
    hint: "decoder-only — a lost packet is guessed from what came before; nothing extra is sent",
  },
  {
    label: "In-band FEC",
    value: "FEC",
    hint: "the encoder tucks a low-rate copy of each frame into the next packet (LBRR); the decoder pulls it out when the original went missing",
  },
];

export const OPUS_EXPECTED_LOSS_PRESETS: Preset<number>[] = [
  { label: "Off", value: 0 },
  ...[1, 5, 10, 20, 30, 50].map((percent) => ({
    label: `${percent}%`,
    value: percent,
  })),
];

export const WAV_SAMPLE_RATE_PRESETS: Preset<number>[] = [
  { label: "8k", value: 8000 },
  { label: "11k", value: 11025 },
  { label: "16k", value: 16000 },
  { label: "22k", value: 22050 },
  { label: "32k", value: 32000 },
  { label: "44.1k", value: 44100 },
  { label: "48k", value: 48000 },
  { label: "96k", value: 96000 },
];

export const WAV_BIT_DEPTH_PRESETS: Preset<WavBitDepth>[] = [
  {
    label: "8-bit",
    value: 8,
    hint: "256 levels. A hiss floor around -48 dB and audible grit on quiet passages.",
  },
  {
    label: "16-bit",
    value: 16,
    hint: "CD quality. 65,536 levels, noise floor around -96 dB.",
  },
  {
    label: "24-bit",
    value: 24,
    hint: "Studio depth. Only larger than 16-bit, not audibly better on playback.",
  },
  {
    label: "32-bit float",
    value: 32,
    hint: "Keeps every sample exactly as it plays here, including peaks above 0 dBFS.",
  },
];

export const WAV_CHANNEL_MODES: Preset<WavChannelMode>[] = [
  { label: "Keep", value: "keep" },
  { label: "Mono", value: "mono" },
];

export const WAV_DITHER_MODES: Preset<boolean>[] = [
  { label: "On", value: true },
  { label: "Off", value: false },
];

export type WavQualityStep = {
  targetSampleRate: number;
  bitDepth: WavBitDepth;
};

export const WAV_QUALITY_LADDER: WavQualityStep[] = [
  { targetSampleRate: 8000, bitDepth: 8 },
  { targetSampleRate: 11025, bitDepth: 8 },
  { targetSampleRate: 16000, bitDepth: 16 },
  { targetSampleRate: 22050, bitDepth: 16 },
  { targetSampleRate: 32000, bitDepth: 16 },
  { targetSampleRate: 44100, bitDepth: 16 },
  { targetSampleRate: 48000, bitDepth: 24 },
  { targetSampleRate: 96000, bitDepth: 24 },
];

export function wavRateLabel(rate: number) {
  return (
    WAV_SAMPLE_RATE_PRESETS.find((p) => p.value === rate)?.label ??
    `${Math.round(rate / 100) / 10}k`
  );
}

export const FLAC_BIT_DEPTH_PRESETS: Preset<FlacBitDepth>[] = [
  {
    label: "16-bit",
    value: 16,
    hint: "CD quality. Plays on almost everything.",
  },
  {
    label: "24-bit",
    value: 24,
    hint: "Studio depth. Larger files, not audibly better on playback.",
  },
];

export const FLAC_COMPRESSION_PRESETS: Preset<number>[] = Array.from(
  { length: 9 },
  (_, level) => ({
    label: String(level),
    value: level,
    hint:
      level === 0
        ? "Fastest to encode, largest file. Same sound at every level."
        : level === 8
          ? "Slowest to encode, smallest file. Same sound at every level."
          : level === 5
            ? "libFLAC's default. Same sound at every level."
            : "Same sound at every level; only file size and encoding time change.",
  }),
);
