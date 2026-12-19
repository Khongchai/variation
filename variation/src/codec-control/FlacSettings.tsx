"use client";

import { FlacOptions } from "@/lib/flaccodec/options";
import { WavOptions } from "@/lib/wavcodec/types";
import {
  FLAC_BIT_DEPTH_PRESETS,
  FLAC_COMPRESSION_PRESETS,
  WAV_CHANNEL_MODES,
  WAV_DITHER_MODES,
  WAV_SAMPLE_RATE_PRESETS,
} from "./codec-presets";
import {
  AdvancedToggle,
  Collapsible,
  Panel,
  Segmented,
} from "../common/controls";

export function FlacSettings({
  settings,
  onChange,
  disabled,
  applying,
  appliedTick,
  advanced,
  onAdvancedChange,
}: {
  settings: FlacOptions;
  onChange: (next: FlacOptions) => void;
  disabled: boolean;
  applying: boolean;
  appliedTick: number;
  advanced: boolean;
  onAdvancedChange: (open: boolean) => void;
}) {
  const depthOptions = FLAC_BIT_DEPTH_PRESETS.filter(
    (p) => p.value <= Math.max(16, settings.sourceBitDepth),
  );
  const rateOptions = WAV_SAMPLE_RATE_PRESETS.filter(
    (p) => p.value <= settings.sampleRate,
  );
  const channelOptions = WAV_CHANNEL_MODES.filter(
    (p) => p.value === "keep" || settings.numChannels > 1,
  );

  return (
    <Panel
      title="FLAC · lossless"
      applying={applying}
      appliedTick={appliedTick}
    >
      <Segmented
        label="Bit depth"
        options={depthOptions}
        value={settings.bitDepth}
        disabled={disabled}
        onChange={(bitDepth) =>
          onChange(WavOptions.withBitDepth(settings, bitDepth))
        }
      />

      <Segmented
        label="Compression"
        options={FLAC_COMPRESSION_PRESETS}
        value={settings.compressionLevel}
        disabled={disabled}
        onChange={(compressionLevel) =>
          onChange({ ...settings, compressionLevel })
        }
      />

      <AdvancedToggle open={advanced} onToggle={onAdvancedChange} />

      <Collapsible open={advanced}>
        <Segmented
          label="Sample rate · Hz"
          options={rateOptions}
          value={settings.targetSampleRate}
          disabled={disabled}
          onChange={(targetSampleRate) =>
            onChange({ ...settings, targetSampleRate })
          }
        />

        <div className="grid grid-cols-2 gap-3">
          <Segmented
            label="Channels"
            options={channelOptions}
            value={settings.channels}
            disabled={disabled || settings.numChannels === 1}
            onChange={(channels) => onChange({ ...settings, channels })}
          />
          <Segmented
            label="Dither"
            options={WAV_DITHER_MODES}
            value={settings.dither}
            disabled={disabled}
            onChange={(dither) => onChange({ ...settings, dither })}
          />
        </div>
      </Collapsible>
    </Panel>
  );
}
