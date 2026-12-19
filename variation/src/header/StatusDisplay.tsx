"use client";

import { formatBytes, formatTime } from "../common/format";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";

export function StatusDisplay() {
  const session = useSession();
  const importState = useReactive(session.library.importState);
  const importNotice = useReactive(session.library.importNotice);
  const active = useReactive(session.active);
  const orchestrator = useReactive(session.orchestrator);
  return (
    <div
      className={[
        "fl-lcd flex h-7 min-w-0 items-center gap-3 px-3",
        importState || importNotice ? "" : "max-sm:hidden",
      ].join(" ")}
    >
      {importState && (
        <span
          role="status"
          className="shrink-0 font-mono text-[11px] text-lcd-text"
        >
          importing {importState.done}/{importState.total}…
        </span>
      )}
      {!importState && importNotice && (
        <span
          role="status"
          title={importNotice.detail}
          className="shrink-0 font-mono text-[11px] text-lcd-text/70"
        >
          {importNotice.text}
        </span>
      )}
      {!active && !importState && (
        <span className="truncate text-[12.5px] text-lcd-text/50">
          no file loaded · drop WAV, FLAC, MP3 or Opus/Ogg anywhere
        </span>
      )}
      {active && orchestrator && (
        <span className="truncate font-mono text-[11px] text-lcd-text/55">
          {orchestrator.sampleRate / 1000} kHz ·{" "}
          {orchestrator.numChannels === 2 ? "stereo" : "mono"} ·{" "}
          {orchestrator.pcmReader.info.bytesPerSample * 8}-bit
          {orchestrator.pcmReader.info.isFloat ? " float" : ""} ·{" "}
          {formatTime(orchestrator.durationInSeconds)} ·{" "}
          {formatBytes(active.originalSize)}
        </span>
      )}
    </div>
  );
}
