"use client";

import { WavOptions, WavQualityKey } from "@/lib/wavcodec/types";
import {
  WAV_BIT_DEPTH_PRESETS,
  WAV_CHANNEL_MODES,
  WAV_DITHER_MODES,
  WAV_QUALITY_LADDER,
  WAV_SAMPLE_RATE_PRESETS,
  WavQualityStep,
  wavRateLabel,
} from "./codec-presets";
import {
  AdvancedToggle,
  Collapsible,
  MorphLabel,
  Panel,
  Segmented,
} from "../common/controls";

function stepKey(step: WavQualityStep): WavQualityKey {
  return `${step.targetSampleRate}/${step.bitDepth}`;
}

function ladderFor(settings: WavOptions): WavQualityStep[] {
  const fits = WAV_QUALITY_LADDER.filter(
    (s) =>
      s.targetSampleRate <= settings.sampleRate &&
      s.bitDepth <= settings.sourceBitDepth,
  );
  const native = {
    targetSampleRate: settings.sampleRate,
    bitDepth: settings.sourceBitDepth,
  };
  const withNative = fits.some((s) => stepKey(s) === stepKey(native))
    ? fits
    : [...fits, native];
  return withNative.filter(
    (s) => s.targetSampleRate <= native.targetSampleRate,
  );
}

export function WavSettings({
  settings,
  onChange,
  disabled,
  applying,
  appliedTick,
  advanced,
  onAdvancedChange,
}: {
  settings: WavOptions;
  onChange: (next: WavOptions) => void;
  disabled: boolean;
  applying: boolean;
  appliedTick: number;
  advanced: boolean;
  onAdvancedChange: (open: boolean) => void;
}) {
  const ladder = ladderFor(settings);
  const ladderOptions = ladder.map((step) => ({
    label: `${wavRateLabel(step.targetSampleRate)} · ${step.bitDepth}b`,
    value: stepKey(step),
  }));
  const currentKey: WavQualityKey = `${settings.targetSampleRate}/${settings.bitDepth}`;
  const rateOptions = WAV_SAMPLE_RATE_PRESETS.filter(
    (p) => p.value <= settings.sampleRate,
  );
  const depthOptions = WAV_BIT_DEPTH_PRESETS.filter(
    (p) => p.value <= settings.sourceBitDepth,
  );
  const channelOptions = WAV_CHANNEL_MODES.filter(
    (p) => p.value === "keep" || settings.numChannels > 1,
  );

  return (
    <Panel title="WAV · PCM" applying={applying} appliedTick={appliedTick}>
      <Segmented
        label={advanced ? "Rate · depth" : "Quality"}
        options={ladderOptions}
        value={currentKey}
        disabled={disabled}
        minCellWidth={104}
        onChange={(key) => {
          const step = ladder[ladderOptions.findIndex((o) => o.value === key)];
          onChange({
            ...WavOptions.withBitDepth(settings, step.bitDepth),
            targetSampleRate: step.targetSampleRate,
          });
        }}
        renderLabel={(o, i) => (
          <MorphLabel simple={i + 1} detailed={o.label} advanced={advanced} />
        )}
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

        <Segmented
          label="Bit depth"
          options={depthOptions}
          value={settings.bitDepth}
          disabled={disabled}
          onChange={(bitDepth) =>
            onChange(WavOptions.withBitDepth(settings, bitDepth))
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
            disabled={disabled || WavOptions.isFloat(settings.bitDepth)}
            onChange={(dither) => onChange({ ...settings, dither })}
          />
        </div>
      </Collapsible>
    </Panel>
  );
}
