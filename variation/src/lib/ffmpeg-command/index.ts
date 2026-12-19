import type { ExportCodec } from "@/lib/exporter";
import { LameOptions } from "@/lib/mp3codec/encoder";
import { LameMode, VbrMode } from "@/lib/mp3codec/types";
import {
  OPUS_AUTO,
  OpusApplication,
  OpusBandwidth,
  OpusOptions,
  OpusSignal,
} from "@/lib/opuscodec/types";
import { FlacOptions } from "@/lib/flaccodec/options";
import { WavOptions } from "@/lib/wavcodec/types";

export type FfmpegRecipe = Readonly<{
  command: string;
  outputName: string;
  notes: readonly string[];
}>;

const OPUS_CUTOFF_HZ: Record<OpusBandwidth, number> = {
  [OpusBandwidth.NARROWBAND]: 4000,
  [OpusBandwidth.MEDIUMBAND]: 6000,
  [OpusBandwidth.WIDEBAND]: 8000,
  [OpusBandwidth.SUPERWIDEBAND]: 12000,
  [OpusBandwidth.FULLBAND]: 20000,
};

const OPUS_APPLICATION_NAMES: Partial<Record<OpusApplication, string>> = {
  [OpusApplication.OPUS_APPLICATION_VOIP]: "voip",
  [OpusApplication.OPUS_APPLICATION_AUDIO]: "audio",
  [OpusApplication.OPUS_APPLICATION_RESTRICTED_LOWDELAY]: "lowdelay",
};

const WAV_PCM_CODECS = {
  8: "pcm_u8",
  16: "pcm_s16le",
  24: "pcm_s24le",
  32: "pcm_f32le",
} as const;

const COLLISION_SUFFIX = "-variation";

class Recipe {
  readonly #inputName: string;
  readonly #extension: string;
  readonly #args: string[] = [];
  readonly #notes: string[] = [];

  public constructor(inputName: string, extension: string) {
    this.#inputName = inputName;
    this.#extension = extension;
  }

  public arg(flag: string, value?: string | number) {
    this.#args.push(flag);
    if (value !== undefined) this.#args.push(String(value));
    return this;
  }

  public note(text: string) {
    this.#notes.push(text);
    return this;
  }

  public build(): FfmpegRecipe {
    const outputName = this.#outputName();
    const parts = [
      "ffmpeg",
      "-i",
      Recipe.#quote(this.#inputName),
      ...this.#args,
      Recipe.#quote(outputName),
    ];
    return Object.freeze({
      command: parts.join(" "),
      outputName,
      notes: Object.freeze([...this.#notes]),
    });
  }

  #outputName() {
    const base = this.#inputName.replace(/\.[^.]+$/, "");
    const plain = `${base}.${this.#extension}`;
    const collides = plain.toLowerCase() === this.#inputName.toLowerCase();
    return collides ? `${base}${COLLISION_SUFFIX}.${this.#extension}` : plain;
  }

  static #quote(name: string) {
    return `"${name.replace(/(["\\$`])/g, "\\$1")}"`;
  }
}

export class FfmpegCommand {
  public static for(codec: ExportCodec, inputName: string): FfmpegRecipe {
    switch (codec.type) {
      case "mp3":
        return FfmpegCommand.#mp3(codec.options, inputName);
      case "opus":
        return FfmpegCommand.#opus(codec.options, inputName);
      case "wav":
        return FfmpegCommand.#wav(codec.options, inputName);
      case "flac":
        return FfmpegCommand.#flac(codec.options, inputName);
      default:
        throw new Error(
          `Unrecognized codec: ${JSON.stringify(codec satisfies never)}`,
        );
    }
  }

  static #mp3(o: LameOptions, inputName: string): FfmpegRecipe {
    const recipe = new Recipe(inputName, "mp3").arg("-c:a", "libmp3lame");
    if (o.outSampleRate !== undefined && o.outSampleRate !== o.sampleRate) {
      recipe.arg("-ar", o.outSampleRate);
    }
    if (o.mode === LameMode.MONO && o.numChannels > 1) {
      recipe.arg("-ac", 1);
    } else if (o.numChannels > 1) {
      recipe.arg("-joint_stereo", o.mode === LameMode.JOINT_STEREO ? 1 : 0);
    }
    switch (o.vbrMode) {
      case VbrMode.OFF:
        recipe.arg("-b:a", `${o.bitRate}k`);
        break;
      case VbrMode.ABR:
        recipe.arg("-abr", 1).arg("-b:a", `${o.bitRate}k`);
        break;
      case VbrMode.ON:
        recipe.arg("-q:a", o.vbrQuality);
        break;
    }
    recipe.arg("-compression_level", o.quality);
    if (o.lowpassFreq !== 0) recipe.arg("-cutoff", o.lowpassFreq);
    if (o.disableReservoir) recipe.arg("-reservoir", 0);
    if (o.highpassFreq !== 0) {
      recipe.note(
        `ffmpeg does not expose LAME's highpass. The closest stand-in is a filter before the encoder: -af highpass=f=${o.highpassFreq}.`,
      );
    }
    if (o.vbrMode !== VbrMode.OFF && (o.vbrMinBitrate || o.vbrMaxBitrate)) {
      recipe.note(
        "ffmpeg does not expose LAME's VBR minimum and maximum bitrate bounds, so those are dropped.",
      );
    }
    recipe.note(
      "ffmpeg omits the Xing/LAME info frame at the start of the file, so the output is a few hundred bytes smaller. The audio frames are identical.",
    );
    return recipe.build();
  }

  static #opus(o: OpusOptions, inputName: string): FfmpegRecipe {
    const recipe = new Recipe(inputName, "opus").arg("-c:a", "libopus");
    if (o.bitrateBps === OPUS_AUTO) {
      recipe.note(
        "Bitrate is on auto, where libopus picks a rate from the signal. ffmpeg has no auto and will use its own default unless you add -b:a.",
      );
    } else {
      recipe.arg("-b:a", o.bitrateBps);
    }
    recipe.arg(
      "-vbr",
      o.bitrateMode === "cbr"
        ? "off"
        : o.bitrateMode === "vbr"
          ? "on"
          : "constrained",
    );
    recipe.arg("-compression_level", o.complexity);
    const application = OPUS_APPLICATION_NAMES[o.application];
    if (application) {
      recipe.arg("-application", application);
    } else {
      recipe.note(
        "The forced SILK or CELT application modes are expert libopus settings that ffmpeg does not expose, so the application flag is left out.",
      );
    }
    recipe
      .arg("-frame_duration", o.frameMs)
      .arg("-cutoff", OPUS_CUTOFF_HZ[o.maxBandwidth]);
    if (o.loss.recovery.expectedLossPercent > 0) {
      recipe.arg("-packet_loss", o.loss.recovery.expectedLossPercent);
    }
    if (o.loss.recovery.recoveryMode === "FEC") recipe.arg("-fec", 1);
    if (o.forceChannels === 1 && o.numChannels > 1) {
      recipe
        .arg("-ac", 1)
        .note(
          "Forced mono is approximated by downmixing before the encoder with -ac 1. libopus's own forced-channel hint is not exposed.",
        );
    }
    if (o.signal !== OpusSignal.AUTO) {
      recipe.note(
        "ffmpeg does not expose the signal hint (voice or music), so libopus will detect it on its own.",
      );
    }
    if (o.loss.generation.genMode !== "none") {
      recipe.note(
        "Packet loss generation is a playback simulation and has no equivalent in an export.",
      );
    }
    return recipe.build();
  }

  static #flac(o: FlacOptions, inputName: string): FfmpegRecipe {
    const recipe = new Recipe(inputName, "flac");
    if (o.targetSampleRate !== o.sampleRate)
      recipe.arg("-ar", o.targetSampleRate);
    if (FlacOptions.outputChannels(o) !== o.numChannels) recipe.arg("-ac", 1);
    recipe.arg("-c:a", "flac").arg("-compression_level", o.compressionLevel);
    if (o.bitDepth === 16) recipe.arg("-sample_fmt", "s16");
    else recipe.arg("-sample_fmt", "s32").arg("-bits_per_raw_sample", 24);
    const reducesDepth = o.bitDepth < o.sourceBitDepth;
    if (o.dither && reducesDepth) {
      recipe.arg("-af", "aresample=dither_method=triangular");
    }
    if (o.targetSampleRate !== o.sampleRate) {
      recipe.note(
        "Both resample with a windowed sinc filter, but the filter designs differ, so the samples will not be bit-identical.",
      );
    }
    if (o.dither && reducesDepth) {
      recipe.note(
        "Triangular is ffmpeg's TPDF dither, the same shape Variation uses. The noise itself is random, so files will differ sample by sample.",
      );
    }
    if (o.dither && !reducesDepth) {
      recipe.note(
        "ffmpeg only dithers when it lowers the bit depth, so this command leaves out the dither Variation adds at the source depth.",
      );
    }
    recipe.note(
      "ffmpeg uses its own FLAC encoder, not libFLAC, and its compression levels are tuned differently. The file decodes to the same samples, but its size will differ slightly.",
    );
    return recipe.build();
  }

  static #wav(o: WavOptions, inputName: string): FfmpegRecipe {
    const recipe = new Recipe(inputName, "wav");
    if (o.targetSampleRate !== o.sampleRate)
      recipe.arg("-ar", o.targetSampleRate);
    if (WavOptions.outputChannels(o) !== o.numChannels) recipe.arg("-ac", 1);
    recipe.arg("-c:a", WAV_PCM_CODECS[o.bitDepth]);
    const reducesDepth = o.bitDepth < o.sourceBitDepth;
    if (o.dither && reducesDepth) {
      recipe.arg("-af", "aresample=dither_method=triangular");
    }
    if (o.targetSampleRate !== o.sampleRate) {
      recipe.note(
        "Both resample with a windowed sinc filter, but the filter designs differ, so the samples will not be bit-identical.",
      );
    }
    if (o.dither && reducesDepth) {
      recipe.note(
        "Triangular is ffmpeg's TPDF dither, the same shape Variation uses. The noise itself is random, so files will differ sample by sample.",
      );
    }
    if (o.dither && !reducesDepth && !WavOptions.isFloat(o.bitDepth)) {
      recipe.note(
        "ffmpeg only dithers when it lowers the bit depth, so this command leaves out the dither Variation adds at the source depth.",
      );
    }
    return recipe.build();
  }
}
