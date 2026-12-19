"use client";

import { OpusPacketInfo, OpusPacketMode } from "@/lib/opuscodec/toc";
import { ReactiveValue } from "@/lib/reactive-value";
import { useCallback, useSyncExternalStore } from "react";
import { Faces } from "../common/Faces";

const MODE_STYLES: Record<OpusPacketMode, string> = {
  SILK: "text-accent [text-shadow:0_0_6px_rgba(245,160,42,0.55)]",
  Hybrid: "text-violet-300 [text-shadow:0_0_6px_rgba(196,181,253,0.5)]",
  CELT: "text-led [text-shadow:0_0_6px_rgba(143,216,63,0.55)]",
};

export function OpusPacketChip({
  packetInfo,
}: {
  packetInfo: ReactiveValue<OpusPacketInfo | null> | null;
}) {
  const subscribe = useCallback(
    (onChange: () => void) =>
      packetInfo ? packetInfo.subscribe(onChange) : () => {},
    [packetInfo],
  );
  const info = useSyncExternalStore(
    subscribe,
    () => packetInfo?.value ?? null,
    () => null,
  );

  return (
    <div className="fl-panel @container flex h-10 items-center gap-2.5 px-3">
      <span
        aria-hidden
        className={["fl-led shrink-0", info ? "fl-led-green" : ""].join(" ")}
      />
      <span className="shrink-0 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
        Live packet
      </span>
      <Faces
        active={info ? "live" : "waiting"}
        className="fl-lcd h-6 min-w-0 flex-1 items-center px-2 font-mono text-xs"
        faces={[
          {
            key: "waiting",
            node: (
              <span className="text-lcd-text/50">waiting for packets…</span>
            ),
          },
          {
            key: "live",
            node: (
              <span className="flex items-center gap-1.5 tabular-nums">
                <span
                  className={[
                    "inline-block w-12 font-semibold transition-colors duration-300",
                    MODE_STYLES[info?.mode ?? "CELT"],
                  ].join(" ")}
                >
                  {info?.mode}
                </span>
                <span className="inline-block w-[11ch]">
                  {info ? `${info.bandwidth} ${info.bandwidthKHz} kHz` : ""}
                </span>
                <span className="text-lcd-text/55">
                  · {info?.stereo ? "stereo" : "mono"}
                </span>
              </span>
            ),
          },
        ]}
      />
      <span className="hidden shrink-0 text-[10px] uppercase tracking-[0.05em] text-muted @[24rem]:inline">
        TOC · ~1 s ahead
      </span>
    </div>
  );
}
