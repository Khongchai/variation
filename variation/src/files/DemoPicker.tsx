"use client";

import { DEMO_TRACKS, DemoAudio, DemoTrack } from "@/lib/demo-audio";
import { formatBytes } from "../common/format";
import { ConvertingRow } from "./file-library";

function DemoRowContent({
  track,
  row,
  lit,
}: {
  track: DemoTrack;
  row: ConvertingRow | undefined;
  lit: boolean;
}) {
  return (
    <>
      <span aria-hidden className="fl-led shrink-0" />
      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">
        {DemoAudio.titleOf(track)}
      </span>
      <span
        className={[
          "shrink-0 font-mono text-[11px]",
          lit ? "opacity-80" : "text-muted",
        ].join(" ")}
      >
        {row
          ? `${row.stage} ${Math.round(row.progress * 100)}%`
          : `${DemoAudio.formatOf(track)} · ${formatBytes(track.bytes)}`}
      </span>
    </>
  );
}

export function DemoPicker({
  converting,
  onDemo,
  onOpenFiles,
}: {
  converting: ConvertingRow[];
  onDemo: (track: DemoTrack) => void;
  onOpenFiles: () => void;
}) {
  const busy = converting.length > 0;
  return (
    <section className="fl-panel w-full max-w-xl">
      <header className="fl-titlebar flex h-7 items-center px-3">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-foreground/90">
          Try a demo
        </span>
      </header>
      <ul className="flex flex-col gap-1.5 p-3">
        {DEMO_TRACKS.map((track) => {
          const row = converting.find((r) => r.name === track.name);
          return (
            <li key={track.name}>
              <button
                type="button"
                disabled={busy}
                aria-busy={row ? true : undefined}
                onClick={() => onDemo(track)}
                className={[
                  "fl-btn relative flex h-9 w-full min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-[3px] px-3 text-left text-foreground outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--accent)] disabled:cursor-not-allowed",
                  busy && !row ? "opacity-40" : "",
                ].join(" ")}
              >
                <DemoRowContent track={track} row={row} lit={false} />
                {row && (
                  <span
                    aria-hidden
                    className="fl-lit absolute inset-0 flex items-center gap-3 px-3 transition-[clip-path] duration-300 ease-out"
                    style={{
                      clipPath: `inset(0 ${(1 - row.progress) * 100}% 0 0)`,
                    }}
                  >
                    <DemoRowContent track={track} row={row} lit />
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
      <footer className="fl-titlebar flex items-center justify-between gap-3 px-3 py-2">
        <span className="min-w-0 font-mono text-[10.5px] text-muted">
          or use your own WAV, FLAC, MP3 or Opus
        </span>
        <button
          type="button"
          onClick={onOpenFiles}
          className="fl-btn fl-btn-blink inline-flex h-9 shrink-0 cursor-pointer items-center px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-white/40"
        >
          Choose files
        </button>
      </footer>
    </section>
  );
}
