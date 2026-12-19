"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { CELL, CROSSFADE, INSTANT } from "../common/motion";
import { Spinner } from "../common/Spinner";

type Face = "idle" | "pending" | "success";

function CrossMark() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M3.2 3.2 8.8 8.8M8.8 3.2 3.2 8.8"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function CheckMark() {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2.6 6.3 4.9 8.6 9.4 3.6"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function ExportButton({
  label,
  progress,
  caption,
  disabled,
  failed = false,
  onClick,
  successHold = 1400,
}: {
  label: string;
  progress: number | null;
  caption?: string;
  disabled: boolean;
  failed?: boolean;
  onClick: () => void;
  successHold?: number;
}) {
  const reduced = useReducedMotion();
  const [success, setSuccess] = useState(false);
  const wasPending = useRef(false);

  useEffect(() => {
    const pending = progress !== null;
    if (wasPending.current && !pending) {
      setSuccess(true);
      const id = setTimeout(() => setSuccess(false), successHold);
      wasPending.current = pending;
      return () => clearTimeout(id);
    }
    wasPending.current = pending;
  }, [progress, successHold]);

  const face: Face =
    progress !== null ? "pending" : success ? "success" : "idle";
  const percent = Math.round((progress ?? 0) * 100);
  const fade = reduced ? INSTANT : CROSSFADE;

  const faces: Array<{ key: Face; text: string; icon: React.ReactNode }> = [
    { key: "idle", text: label, icon: null },
    {
      key: "pending",
      text: caption
        ? `Exporting ${caption} · ${percent}%`
        : `Exporting… ${percent}%`,
      icon: <Spinner still={reduced === true || face !== "pending"} />,
    },
    {
      key: "success",
      text: failed ? "Export failed" : "Exported",
      icon: failed ? <CrossMark /> : <CheckMark />,
    },
  ];

  return (
    <motion.button
      type="button"
      disabled={disabled || face === "pending"}
      aria-label={faces.find((f) => f.key === face)?.text ?? label}
      aria-busy={face === "pending" || undefined}
      whileTap={
        disabled || face === "pending" || reduced ? undefined : { y: 1 }
      }
      transition={CELL}
      onClick={onClick}
      className="fl-lit relative inline-flex h-7 min-w-[9rem] select-none items-center justify-center rounded-[3px] border border-[#1a1208] px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] outline-none focus-visible:ring-2 focus-visible:ring-white/40 disabled:cursor-not-allowed disabled:opacity-40"
      style={{ touchAction: "manipulation" }}
    >
      <span aria-hidden className="relative grid place-items-center">
        {faces.map((f) => (
          <motion.span
            key={f.key}
            initial={false}
            animate={
              f.key === face
                ? { opacity: 1, y: 0, filter: "blur(0px)" }
                : { opacity: 0, y: 3, filter: "blur(3px)" }
            }
            transition={fade}
            className="col-start-1 row-start-1 flex items-center justify-center gap-1.5 whitespace-nowrap tabular-nums"
          >
            {f.icon}
            {f.text}
          </motion.span>
        ))}
      </span>
      <span role="status" aria-live="polite" className="sr-only">
        {face === "success"
          ? failed
            ? "Export failed"
            : "Exported"
          : face === "pending"
            ? `Exporting ${percent}%`
            : ""}
      </span>
    </motion.button>
  );
}
