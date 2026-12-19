"use client";

import { LameOptions } from "@/lib/mp3codec/encoder";
import { VbrMode } from "@/lib/mp3codec/types";
import {
  MP3_BITRATE_PRESETS,
  MP3_CHANNEL_MODES,
  MP3_HIGHPASS_PRESETS,
  MP3_LOWPASS_PRESETS,
  MP3_RESERVOIR_MODES,
  MP3_VBR_MAX_PRESETS,
  MP3_VBR_MIN_PRESETS,
  MP3_VBR_MODES,
} from "./codec-presets";
import {
  AdvancedToggle,
  Collapsible,
  KnobRow,
  MorphLabel,
  Panel,
  Segmented,
} from "../common/controls";

export function Mp3Settings({
  settings,
  onChange,
  disabled,
  applying,
  appliedTick,
  advanced,
  onAdvancedChange,
}: {
  settings: LameOptions;
  onChange: (next: LameOptions) => void;
  disabled: boolean;
  applying: boolean;
  appliedTick: number;
  advanced: boolean;
  onAdvancedChange: (open: boolean) => void;
}) {
  const vbrOn = settings.vbrMode === VbrMode.ON;
  const vbrActive = settings.vbrMode !== VbrMode.OFF;

  const qualityLabel = advanced
    ? vbrOn
      ? "Bitrate · ignored in VBR"
      : "Bitrate · kbps"
    : "Quality";
  return (
    <Panel title="MP3 · LAME" applying={applying} appliedTick={appliedTick}>
      <Segmented
        label={qualityLabel}
        options={MP3_BITRATE_PRESETS}
        value={settings.bitRate}
        disabled={disabled || vbrOn}
        onChange={(bitRate) => onChange({ ...settings, bitRate })}
        renderLabel={(o, i) => (
          <MorphLabel simple={i + 1} detailed={o.label} advanced={advanced} />
        )}
      />

      <AdvancedToggle open={advanced} onToggle={onAdvancedChange} />

      <Collapsible open={advanced}>
        <Segmented
          label="Mode"
          options={MP3_VBR_MODES}
          value={settings.vbrMode}
          disabled={disabled}
          onChange={(vbrMode) => onChange({ ...settings, vbrMode })}
        />

        <KnobRow
          label={<>VBR quality · V{settings.vbrQuality}</>}
          value={settings.vbrQuality}
          min={0}
          max={9}
          disabled={disabled || !vbrOn}
          onChange={(vbrQuality) => onChange({ ...settings, vbrQuality })}
        />

        <div className="grid grid-cols-2 gap-3">
          <Segmented
            label="VBR min"
            options={MP3_VBR_MIN_PRESETS}
            value={settings.vbrMinBitrate}
            disabled={disabled || !vbrActive}
            onChange={(vbrMinBitrate) =>
              onChange({ ...settings, vbrMinBitrate })
            }
          />
          <Segmented
            label="VBR max"
            options={MP3_VBR_MAX_PRESETS}
            value={settings.vbrMaxBitrate}
            disabled={disabled || !vbrActive}
            onChange={(vbrMaxBitrate) =>
              onChange({ ...settings, vbrMaxBitrate })
            }
          />
        </div>

        <Segmented
          label="Channels"
          options={MP3_CHANNEL_MODES}
          value={settings.mode}
          disabled={disabled}
          onChange={(mode) => onChange({ ...settings, mode })}
        />

        <Segmented
          label="Lowpass · Hz"
          options={MP3_LOWPASS_PRESETS}
          value={settings.lowpassFreq}
          disabled={disabled}
          onChange={(lowpassFreq) => onChange({ ...settings, lowpassFreq })}
        />

        <div className="grid grid-cols-2 gap-3">
          <Segmented
            label="Highpass · Hz"
            options={MP3_HIGHPASS_PRESETS}
            value={settings.highpassFreq}
            disabled={disabled}
            onChange={(highpassFreq) => onChange({ ...settings, highpassFreq })}
          />
          <Segmented
            label="Bit reservoir"
            options={MP3_RESERVOIR_MODES}
            value={settings.disableReservoir}
            disabled={disabled}
            onChange={(disableReservoir) =>
              onChange({ ...settings, disableReservoir })
            }
          />
        </div>

        <KnobRow
          label={<>Algorithm quality · -q {settings.quality}</>}
          value={settings.quality}
          min={0}
          max={9}
          disabled={disabled}
          onChange={(quality) => onChange({ ...settings, quality })}
        />
      </Collapsible>
    </Panel>
  );
}
