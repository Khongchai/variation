"use client";

import {
  OPUS_AUTO,
  OPUS_DEFAULT_BITRATE_BPS,
  OpusOptions,
} from "@/lib/opuscodec/types";
import {
  OPUS_APPLICATIONS,
  OPUS_BANDWIDTHS,
  OPUS_BITRATE_MODES,
  OPUS_BITRATE_PRESETS,
  OPUS_CHANNEL_MODES,
  OPUS_SIGNALS,
} from "./codec-presets";
import {
  AdvancedToggle,
  Collapsible,
  KnobRow,
  MorphLabel,
  Panel,
  Segmented,
} from "../common/controls";

const SIMPLE_BITRATE_PRESETS = OPUS_BITRATE_PRESETS.filter(
  (o) => o.value !== OPUS_AUTO,
);

export function OpusSettings({
  settings,
  onChange,
  disabled,
  applying,
  appliedTick,
  advanced,
  onAdvancedChange,
}: {
  settings: OpusOptions;
  onChange: (next: OpusOptions) => void;
  disabled: boolean;
  applying: boolean;
  appliedTick: number;
  advanced: boolean;
  onAdvancedChange: (open: boolean) => void;
}) {
  const setAdvanced = (open: boolean) => {
    if (!open && settings.bitrateBps === OPUS_AUTO) {
      onChange({ ...settings, bitrateBps: OPUS_DEFAULT_BITRATE_BPS });
    }
    onAdvancedChange(open);
  };

  return (
    <Panel title="Opus · libopus" applying={applying} appliedTick={appliedTick}>
      <Segmented
        label={advanced ? "Bitrate · kbps" : "Quality"}
        options={advanced ? OPUS_BITRATE_PRESETS : SIMPLE_BITRATE_PRESETS}
        value={settings.bitrateBps}
        disabled={disabled}
        onChange={(bitrateBps) => onChange({ ...settings, bitrateBps })}
        renderLabel={(o) =>
          o.value === OPUS_AUTO ? (
            o.label
          ) : (
            <MorphLabel
              simple={SIMPLE_BITRATE_PRESETS.indexOf(o) + 1}
              detailed={o.label}
              advanced={advanced}
            />
          )
        }
      />

      <AdvancedToggle open={advanced} onToggle={setAdvanced} />

      <Collapsible open={advanced}>
        <Segmented
          label="Mode"
          options={OPUS_BITRATE_MODES}
          value={settings.bitrateMode}
          disabled={disabled}
          onChange={(bitrateMode) => onChange({ ...settings, bitrateMode })}
        />

        <Segmented
          label="Bandwidth ceiling"
          options={OPUS_BANDWIDTHS}
          value={settings.maxBandwidth}
          disabled={disabled}
          onChange={(maxBandwidth) => onChange({ ...settings, maxBandwidth })}
        />

        <div className="grid grid-cols-2 gap-3">
          <Segmented
            label="Signal hint"
            options={OPUS_SIGNALS}
            value={settings.signal}
            disabled={disabled}
            onChange={(signal) => onChange({ ...settings, signal })}
          />
          <Segmented
            label="Channels"
            options={OPUS_CHANNEL_MODES.filter(
              (o) => o.value !== 2 || settings.numChannels === 2,
            )}
            value={settings.forceChannels}
            disabled={disabled}
            onChange={(forceChannels) =>
              onChange({ ...settings, forceChannels })
            }
          />
        </div>

        <Segmented
          label="Application"
          options={OPUS_APPLICATIONS}
          value={settings.application}
          disabled={disabled}
          onChange={(application) => onChange({ ...settings, application })}
        />

        <KnobRow
          label="Complexity"
          value={settings.complexity}
          min={0}
          max={10}
          disabled={disabled}
          onChange={(complexity) => onChange({ ...settings, complexity })}
        />
      </Collapsible>
    </Panel>
  );
}
