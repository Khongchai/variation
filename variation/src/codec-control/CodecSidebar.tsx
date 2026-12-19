"use client";

import { OpusCodecWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/opusCodecWorker/bridge";
import { useState } from "react";
import { Mp3Settings } from "./Mp3Settings";
import { OpusLossSettings } from "./OpusLossSettings";
import { OpusPacketChip } from "./OpusPacketChip";
import { OpusRecoverySettings } from "./OpusRecoverySettings";
import { OpusSettings } from "./OpusSettings";
import { FlacSettings } from "./FlacSettings";
import { WavSettings } from "./WavSettings";
import { CODEC_MODES } from "./codec-presets";
import { Collapsible, Segmented } from "../common/controls";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";
import { SizeEstimatePanel } from "./SizeEstimatePanel";

export function CodecSidebar() {
  const [scrolled, setScrolled] = useState(false);
  return (
    <aside
      onScroll={(e) => {
        const next = e.currentTarget.scrollTop > 0;
        if (next !== scrolled) setScrolled(next);
      }}
      className="fl-grid fl-scroll flex min-h-0 flex-col gap-3 border-t border-black/50 p-3 lg:border-l lg:border-t-0 [&>*]:shrink-0"
    >
      <div
        className={[
          "fl-grid sticky -mx-3 -mt-3 -top-3 z-10 transition-shadow duration-300",
          scrolled
            ? "shadow-[0_1px_0_rgba(0,0,0,0.7),0_18px_28px_-8px_rgba(0,0,0,0.9)]"
            : "shadow-none",
        ].join(" ")}
      >
        <SizeEstimatePanel />
      </div>
      <CodecSettings />
    </aside>
  );
}

function CodecSettings() {
  const session = useSession();
  const { codec } = session;
  const [advanced, setAdvanced] = useState(false);
  const orchestrator = useReactive(session.orchestrator);
  const switching = useReactive(session.switching);
  const kind = useReactive(codec.kind);
  const comparing = useReactive(codec.comparing);
  const applying = useReactive(codec.applying);
  const appliedTick = useReactive(codec.appliedTick);
  const mp3 = useReactive(codec.mp3);
  const opus = useReactive(codec.opus);
  const wav = useReactive(codec.wav);
  const flac = useReactive(codec.flac);
  const disabled = !orchestrator || comparing || switching;
  const currentBridge = orchestrator?.codec.getCurrentCodecBridge();
  const opusBridge =
    currentBridge instanceof OpusCodecWorkerBridge ? currentBridge : null;
  const shared = { disabled, applying, appliedTick };
  return (
    <>
      <Segmented
        label="Codec"
        showLabel={false}
        size="lg"
        options={CODEC_MODES}
        value={kind}
        disabled={disabled}
        onChange={codec.switchTo}
      />
      {kind === "mp3" && (
        <Mp3Settings
          settings={mp3}
          onChange={codec.applyMp3}
          advanced={advanced}
          onAdvancedChange={setAdvanced}
          {...shared}
        />
      )}
      {kind === "opus" && (
        <OpusSettings
          settings={opus}
          onChange={codec.applyOpus}
          advanced={advanced}
          onAdvancedChange={setAdvanced}
          {...shared}
        />
      )}
      {kind === "opus" && (
        <Collapsible
          open={advanced}
          className="-mt-3"
          innerClassName="flex flex-col gap-3 pt-3"
        >
          <OpusPacketChip packetInfo={opusBridge?.packetInfo ?? null} />
          <OpusLossSettings
            settings={opus}
            onChange={codec.applyOpus}
            lossStats={opusBridge?.lossStats ?? null}
            {...shared}
          />
          <OpusRecoverySettings
            settings={opus}
            onChange={codec.applyOpus}
            {...shared}
          />
        </Collapsible>
      )}
      {kind === "wav" && (
        <WavSettings
          settings={wav}
          onChange={codec.applyWav}
          advanced={advanced}
          onAdvancedChange={setAdvanced}
          {...shared}
        />
      )}
      {kind === "flac" && (
        <FlacSettings
          settings={flac}
          onChange={codec.applyFlac}
          advanced={advanced}
          onAdvancedChange={setAdvanced}
          {...shared}
        />
      )}
    </>
  );
}
