"use client";

import { CodecOrchestrator } from "@/lib/codec-orchestrator";
import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef } from "react";
import { Faces } from "../common/Faces";
import { CELL, INSTANT } from "../common/motion";
import { WaveformSeek } from "./WaveformSeek";
import { PCMSourceFile } from "@/lib/pcm-source-file";
import { formatTime } from "../common/format";

const PLAY = [
  "M 8 5 L 14 8.5 L 14 15.5 L 8 19 Z",
  "M 14 8.5 L 20 12 L 20 12 L 14 15.5 Z",
];
const PAUSE = [
  "M 8 5 L 11.5 5 L 11.5 19 L 8 19 Z",
  "M 15 5 L 18.5 5 L 18.5 19 L 15 19 Z",
];

function Chevron({ direction }: { direction: -1 | 1 }) {
  return (
    <svg
      viewBox="0 0 12 12"
      width="12"
      height="12"
      fill="none"
      aria-hidden
      style={{ transform: direction === 1 ? "scaleX(-1)" : undefined }}
    >
      <path
        d="M7.5 2.5 4 6l3.5 3.5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IdleTransport() {
  return (
    <div className="fl-panel flex items-center gap-3 p-3 backdrop-blur-md">
      <span
        aria-hidden
        className="fl-btn flex size-9 items-center justify-center rounded-[3px] text-foreground opacity-40"
      >
        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
          {PLAY.map((d) => (
            <path key={d} d={d} />
          ))}
        </svg>
      </span>
      <div className="fl-lcd flex h-9 items-center gap-1.5 px-3 font-mono text-sm tabular-nums text-lcd-text/50">
        <span>0:00</span>
        <span>/</span>
        <span>0:00</span>
      </div>
    </div>
  );
}

export function Transport({
  file,
  files,
  orchestrator,
  playing,
  switching,
  onPlay,
  onPause,
  onOpenFiles,
  onStep,
  canCompare,
  comparing,
  onCompareStart,
  onCompareEnd,
  codecLabel,
}: {
  file: PCMSourceFile;
  files: PCMSourceFile[];
  orchestrator: CodecOrchestrator;
  playing: boolean;
  switching: boolean;
  onPlay: () => void;
  onPause: () => void;
  onOpenFiles: () => void;
  onStep: (delta: -1 | 1) => void;
  canCompare: boolean;
  comparing: boolean;
  onCompareStart: () => void;
  onCompareEnd: () => void;
  codecLabel: string;
}) {
  const slider = useRef<HTMLInputElement | null>(null);
  const timeLabel = useRef<HTMLSpanElement | null>(null);
  const dragging = useRef(false);
  const dragValue = useRef<number | null>(null);
  const raf = useRef<number | null>(null);
  const reduced = useReducedMotion();

  useEffect(() => {
    const unsub = orchestrator.positionAsSeconds.subscribe((seconds) => {
      if (dragging.current) return;
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(() => {
        if (dragging.current) return;
        if (slider.current) {
          slider.current.value = String(
            (seconds / orchestrator.durationInSeconds) * 100,
          );
        }
        if (timeLabel.current) {
          timeLabel.current.textContent = formatTime(seconds);
        }
      });
    });
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      unsub();
    };
  }, [orchestrator]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (e.code !== "Space") return;
      if (e.target instanceof HTMLInputElement) return;
      if (e.target instanceof HTMLButtonElement) e.target.blur();
      e.preventDefault();
      if (e.repeat) return;
      if (playing) onPause();
      else onPlay();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, [playing, onPlay, onPause]);

  useEffect(() => {
    if (!canCompare) return;
    const down = (e: KeyboardEvent) => {
      if (e.code !== "KeyC") return;
      if (e.target instanceof HTMLInputElement) return;
      e.preventDefault();
      if (e.repeat) return;
      onCompareStart();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== "KeyC") return;
      e.preventDefault();
      onCompareEnd();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
    };
  }, [canCompare, onCompareStart, onCompareEnd]);

  const trackIndex = files.indexOf(file);
  const canStep = files.length > 1 && !switching;

  const seekToPercent = (percent: number) => {
    void orchestrator.player.seekToSeconds(
      (percent / 100) * orchestrator.durationInSeconds,
    );
  };

  return (
    <div className="fl-panel @container flex flex-col gap-2.5 p-3 backdrop-blur-md">
      <WaveformSeek file={file} orchestrator={orchestrator} playing={playing} />
      <input
        ref={slider}
        type="range"
        min={0}
        max={100}
        step={0.1}
        defaultValue={0}
        aria-label="Seek"
        className="fl-fader w-full"
        onInput={(e) => {
          dragging.current = true;
          dragValue.current = Number(e.currentTarget.value);
        }}
        onPointerUp={() => {
          if (!dragging.current) return;
          const requested = dragValue.current;
          dragging.current = false;
          dragValue.current = null;
          if (requested == null) return;
          seekToPercent(requested);
        }}
      />

      <div className="fl-transport">
        <motion.button
          type="button"
          onClick={playing ? onPause : onPlay}
          aria-label={playing ? "Pause" : "Play"}
          aria-pressed={playing}
          title={playing ? "Pause (Space)" : "Play (Space)"}
          whileHover={reduced ? undefined : { scale: 1.04 }}
          whileTap={reduced ? undefined : { scale: 0.94 }}
          transition={reduced ? INSTANT : CELL}
          className={[
            "flex size-9 items-center justify-center rounded-[3px] outline-none [grid-area:play] transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-white/40",
            playing
              ? "fl-lit border border-[#1a1208]"
              : "fl-btn text-foreground",
          ].join(" ")}
          style={{ touchAction: "manipulation" }}
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="currentColor"
            aria-hidden
            style={{ display: "block" }}
          >
            {(playing ? PAUSE : PLAY).map((d, i) => (
              <motion.path
                key={i}
                initial={false}
                animate={{ d }}
                transition={reduced ? INSTANT : CELL}
              />
            ))}
          </svg>
        </motion.button>

        <div className="fl-lcd flex h-9 items-center gap-1.5 px-3 font-mono text-sm tabular-nums [grid-area:time]">
          <span ref={timeLabel}>0:00</span>
          <span className="text-lcd-text/50">/</span>
          <span className="text-lcd-text/50">
            {formatTime(orchestrator.durationInSeconds)}
          </span>
        </div>

        <div className="flex min-w-0 items-center gap-1 [grid-area:track]">
          <button
            type="button"
            aria-label="Previous track"
            disabled={!canStep}
            onClick={() => onStep(-1)}
            className="fl-btn flex size-9 shrink-0 items-center justify-center rounded-[3px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Chevron direction={-1} />
          </button>
          <div
            title={file.name}
            className="fl-lcd flex h-9 min-w-0 flex-1 items-center gap-2 px-3 font-mono text-xs"
          >
            {files.length > 1 && (
              <span className="shrink-0 tabular-nums text-lcd-text/50">
                {trackIndex + 1}/{files.length}
              </span>
            )}
            <span className="truncate">{file.name}</span>
          </div>
          <button
            type="button"
            aria-label="Next track"
            disabled={!canStep}
            onClick={() => onStep(1)}
            className="fl-btn flex size-9 shrink-0 items-center justify-center rounded-[3px] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Chevron direction={1} />
          </button>
        </div>
        <button
          type="button"
          disabled={switching}
          onClick={onOpenFiles}
          className="fl-btn inline-flex h-9 shrink-0 cursor-pointer items-center justify-self-end px-3 [grid-area:files] @md:justify-self-start text-[12.5px] font-semibold uppercase tracking-[0.05em] text-foreground outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Choose files
        </button>

        <div className="flex min-w-0 items-center gap-3 [grid-area:compare]">
          <span
            className={[
              "fl-lcd flex h-9 items-center px-3 font-mono text-xs uppercase transition-colors duration-200",
              comparing
                ? "text-led [text-shadow:0_0_6px_rgba(143,216,63,0.5)]"
                : "",
            ].join(" ")}
          >
            <Faces
              active={comparing ? "original" : "encoded"}
              className="justify-items-center"
              faces={[
                { key: "encoded", node: codecLabel },
                { key: "original", node: "ORIGINAL" },
              ]}
            />
          </span>
          <motion.button
            type="button"
            disabled={!canCompare}
            aria-label={
              comparing ? "Release for encoded" : "Hold to hear original"
            }
            aria-pressed={comparing}
            whileTap={!canCompare || reduced ? undefined : { y: 1 }}
            transition={reduced ? INSTANT : CELL}
            onPointerDown={(e) => {
              e.preventDefault();
              onCompareStart();
            }}
            onPointerUp={onCompareEnd}
            onPointerLeave={() => comparing && onCompareEnd()}
            onPointerCancel={onCompareEnd}
            onContextMenu={(e) => e.preventDefault()}
            className={[
              "inline-flex h-9 select-none items-center justify-center rounded-[3px] px-3 @max-md:flex-1 text-[12.5px] font-semibold uppercase tracking-[0.04em] transition-colors duration-200",
              !canCompare
                ? "fl-btn cursor-not-allowed text-muted opacity-50"
                : comparing
                  ? "fl-lit border border-[#1a1208]"
                  : "fl-btn text-foreground",
            ].join(" ")}
          >
            <Faces
              active={comparing ? "release" : "hold"}
              className="justify-items-center"
              faces={[
                { key: "hold", node: "Hold to hear original" },
                { key: "release", node: "Release for encoded" },
              ]}
            />
            <kbd
              className={[
                "ml-2 rounded-[2px] border px-1 font-mono text-[10px] @max-md:hidden",
                comparing
                  ? "border-accent-ink/40 text-accent-ink/80"
                  : "border-white/20 text-muted",
              ].join(" ")}
            >
              C
            </kbd>
          </motion.button>
        </div>
      </div>
    </div>
  );
}
