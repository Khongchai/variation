"use client";

import { LossStats } from "@/lib/codec-orchestrator/audio-codec-pipeline/opusCodecWorker/loss-generator";
import { OpusOptions } from "@/lib/opuscodec/types";
import { ReactiveValue } from "@/lib/reactive-value";
import { useCallback, useSyncExternalStore } from "react";
import {
  OPUS_FRAME_MS_PRESETS,
  OPUS_LOSS_MODES,
  OPUS_LOSS_RATE_PRESETS,
} from "./codec-presets";
import { Panel, Segmented } from "../common/controls";
import { Faces } from "../common/Faces";
import { ValueFlash } from "../common/ValueFlash";

const DEFAULT_LOSS_RATIO = 0.1;

export function OpusLossSettings({
  settings,
  onChange,
  disabled,
  applying,
  appliedTick,
  lossStats,
}: {
  settings: OpusOptions;
  onChange: (next: OpusOptions) => void;
  disabled: boolean;
  applying: boolean;
  appliedTick: number;
  lossStats: ReactiveValue<LossStats> | null;
}) {
  const generation = settings.loss.generation;
  const enabled = generation.genMode !== "none";
  const updateGeneration = (patch: Partial<typeof generation>) =>
    onChange({
      ...settings,
      loss: { ...settings.loss, generation: { ...generation, ...patch } },
    });

  return (
    <Panel
      title="Packet loss · simulation"
      applying={applying}
      appliedTick={appliedTick}
    >
      <Segmented
        label="Packet size · ms"
        options={OPUS_FRAME_MS_PRESETS}
        value={settings.frameMs}
        disabled={disabled}
        onChange={(frameMs) => onChange({ ...settings, frameMs })}
      />

      <Segmented
        label="Loss model"
        options={OPUS_LOSS_MODES}
        value={generation.genMode}
        disabled={disabled}
        onChange={(genMode) => {
          const needsDefaultRatio =
            genMode !== "none" && generation.ratio === 0;
          updateGeneration({
            genMode,
            ratio: needsDefaultRatio ? DEFAULT_LOSS_RATIO : generation.ratio,
          });
        }}
      />

      <Segmented
        label="Loss rate"
        options={OPUS_LOSS_RATE_PRESETS}
        value={generation.ratio}
        disabled={disabled || !enabled}
        onChange={(ratio) => updateGeneration({ ratio })}
      />

      <LossCounter lossStats={enabled ? lossStats : null} />
    </Panel>
  );
}

function LossCounter({
  lossStats,
}: {
  lossStats: ReactiveValue<LossStats> | null;
}) {
  const subscribe = useCallback(
    (onChange: () => void) =>
      lossStats ? lossStats.subscribe(onChange) : () => {},
    [lossStats],
  );
  const stats = useSyncExternalStore(
    subscribe,
    () => lossStats?.value ?? null,
    () => lossStats?.value ?? null,
  );
  const percent =
    !stats || stats.total === 0 ? 0 : (100 * stats.lost) / stats.total;

  return (
    <div className="fl-lcd flex h-9 items-center justify-between px-3 font-mono text-xs">
      <span className="text-lcd-text/55 uppercase tracking-[0.05em]">
        packets lost
      </span>
      <Faces
        active={stats ? "live" : "off"}
        className="justify-items-end"
        faces={[
          { key: "off", node: <span className="text-lcd-text/40">off</span> },
          {
            key: "live",
            node: (
              <span className="tabular-nums">
                <ValueFlash
                  value={stats?.lost ?? 0}
                  goodDirection="down"
                  className="px-0"
                />
                {" / "}
                {stats?.total ?? 0}
                <span className="text-lcd-text/55">
                  {" "}
                  · {percent.toFixed(1)}%
                </span>
              </span>
            ),
          },
        ]}
      />
    </div>
  );
}
