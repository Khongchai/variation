"use client";

import { GuessResult } from "@/lib/guesser";
import { motion, useReducedMotion } from "motion/react";
import { CodecKind } from "./codec-presets";
import { formatBytes } from "../common/format";
import { Spinner } from "../common/Spinner";
import { CROSSFADE, FILL, INSTANT } from "../common/motion";
import { SettledFlash } from "../common/SettledFlash";
import { ValueFlash } from "../common/ValueFlash";

export function SizeEstimate({
  codec,
  originalBytes,
  originalFormat,
  estimate,
  estimating,
  estimateTick,
}: {
  codec: CodecKind;
  originalBytes: number;
  originalFormat: string;
  estimate: GuessResult | null;
  estimating: boolean;
  estimateTick: number;
}) {
  const reduced = useReducedMotion();
  const isWav = codec === "wav";
  const outBytes = estimate?.estimatedOutputBytes ?? null;
  const ratio =
    outBytes == null || originalBytes <= 0 ? null : outBytes / originalBytes;
  const savings = ratio == null ? null : Math.round((1 - ratio) * 100);

  return (
    <section className="fl-panel relative overflow-hidden">
      <header className="fl-titlebar flex h-7 items-center justify-between px-3">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-foreground/90">
          Estimated output
        </span>
        <span className="flex items-center gap-2 font-mono text-[10.5px] text-muted">
          <motion.span
            aria-hidden
            initial={false}
            animate={{ opacity: estimating ? 1 : 0 }}
            transition={reduced ? INSTANT : CROSSFADE}
            className="flex text-accent"
          >
            <Spinner still={reduced === true || !estimating} />
          </motion.span>
          {originalBytes > 0
            ? `from ${formatBytes(originalBytes)} ${originalFormat}`
            : "waiting for a file"}
        </span>
      </header>

      <div className="flex flex-col gap-2.5 p-3">
        <div className="fl-lcd flex h-14 items-center justify-between px-3">
          <motion.span
            initial={false}
            animate={{ opacity: estimating ? 0.55 : 1 }}
            transition={reduced ? INSTANT : CROSSFADE}
            className="font-mono text-[26px] font-semibold leading-none"
          >
            <ValueFlash
              value={outBytes ?? 0}
              format={(v) => (outBytes == null ? "—" : `≈ ${formatBytes(v)}`)}
              goodDirection="down"
              className={outBytes == null ? "text-muted" : ""}
            />
          </motion.span>
          <motion.span
            initial={false}
            animate={{ opacity: savings == null ? 0 : 1 }}
            transition={reduced ? INSTANT : CROSSFADE}
            className={[
              "font-mono text-sm font-semibold",
              savings != null && savings < 0
                ? "text-accent [text-shadow:0_0_6px_rgba(245,160,42,0.5)]"
                : "text-led [text-shadow:0_0_6px_rgba(143,216,63,0.5)]",
            ].join(" ")}
          >
            <ValueFlash
              value={savings ?? 0}
              format={(v) => (v < 0 ? `+${-v}%` : `−${v}%`)}
              goodDirection="up"
              className="px-0"
            />
          </motion.span>
        </div>

        <div className="fl-well relative h-[14px] overflow-hidden p-[3px]">
          <div className="fl-meter relative h-full overflow-hidden">
            <motion.span
              aria-hidden
              className="absolute inset-0 block origin-left bg-gradient-to-r from-accent-deep to-accent"
              initial={false}
              animate={{ scaleX: Math.min(1, Math.max(0.01, ratio ?? 0)) }}
              transition={reduced ? INSTANT : FILL}
            />
          </div>
        </div>

        <p className="h-4 text-[11.5px] text-muted">
          {isWav
            ? "Exact. Rate × depth × channels × length, no sampling."
            : "Sampled from six 10 s windows across the file."}
        </p>
      </div>

      <SettledFlash tick={estimateTick} busy={estimating} />
    </section>
  );
}
