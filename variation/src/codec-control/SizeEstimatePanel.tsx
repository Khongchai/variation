"use client";

import { SizeEstimate } from "./SizeEstimate";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";

export function SizeEstimatePanel() {
  const session = useSession();
  const { estimator, codec } = session;
  const active = useReactive(session.active);
  const kind = useReactive(codec.kind);
  const appliedTick = useReactive(codec.appliedTick);
  const estimate = useReactive(estimator.estimate);
  const estimating = useReactive(estimator.estimating);
  const estimateTick = useReactive(estimator.estimateTick);
  const wavEstimate = useReactive(estimator.wavEstimate);
  const isWav = kind === "wav";
  return (
    <SizeEstimate
      codec={kind}
      originalBytes={active?.originalSize ?? 0}
      originalFormat={active?.formatLabel ?? ""}
      estimate={isWav ? wavEstimate : estimate}
      estimating={!isWav && estimating}
      estimateTick={isWav ? appliedTick : estimateTick}
    />
  );
}
