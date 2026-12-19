"use client";

import { OpusOptions } from "@/lib/opuscodec/types";
import {
  OPUS_EXPECTED_LOSS_PRESETS,
  OPUS_RECOVERY_MODES,
} from "./codec-presets";
import { Panel, Segmented } from "../common/controls";

export function OpusRecoverySettings({
  settings,
  onChange,
  disabled,
  applying,
  appliedTick,
}: {
  settings: OpusOptions;
  onChange: (next: OpusOptions) => void;
  disabled: boolean;
  applying: boolean;
  appliedTick: number;
}) {
  const recovery = settings.loss.recovery;
  const updateRecovery = (patch: Partial<typeof recovery>) =>
    onChange({
      ...settings,
      loss: { ...settings.loss, recovery: { ...recovery, ...patch } },
    });

  return (
    <Panel title="Loss recovery" applying={applying} appliedTick={appliedTick}>
      <Segmented
        label="Recovery"
        options={OPUS_RECOVERY_MODES}
        value={recovery.recoveryMode}
        disabled={disabled}
        onChange={(recoveryMode) => updateRecovery({ recoveryMode })}
      />
      <Segmented
        label="Expected loss"
        options={OPUS_EXPECTED_LOSS_PRESETS}
        value={recovery.expectedLossPercent}
        disabled={disabled}
        onChange={(expectedLossPercent) =>
          updateRecovery({ expectedLossPercent })
        }
      />
    </Panel>
  );
}
