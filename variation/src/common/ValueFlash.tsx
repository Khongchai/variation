"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { ReactNode, useEffect, useRef, useState } from "react";
import { CELL, CLEAR, DROP, INSTANT, POP, ROLL } from "./motion";

export type FlashDirection = "up" | "down";

type FlashState = {
  direction: FlashDirection | null;
  changeId: number;
  flashing: boolean;
};

export function useValueFlash(value: number, hold = 900): FlashState {
  const [state, setState] = useState<FlashState>({
    direction: null,
    changeId: 0,
    flashing: false,
  });
  const previous = useRef(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const prior = previous.current;
    if (Object.is(prior, value)) return;
    previous.current = value;
    const delta = value - prior;
    if (delta === 0 || !Number.isFinite(delta)) return;

    setState((prev) => ({
      direction: delta > 0 ? "up" : "down",
      changeId: prev.changeId + 1,
      flashing: true,
    }));

    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      setState((prev) => (prev.flashing ? { ...prev, flashing: false } : prev));
    }, hold);
  }, [value, hold]);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  return state;
}

const GLYPH: Record<FlashDirection, ReactNode> = {
  up: <path d="M128 68 L210 180 H46 Z" />,
  down: <path d="M128 188 L46 76 H210 Z" />,
};

export function ValueFlash({
  value,
  format = (v) => String(v),
  goodDirection = "up",
  hold = 900,
  className = "",
}: {
  value: number;
  format?: (value: number) => string;
  goodDirection?: FlashDirection;
  hold?: number;
  className?: string;
}) {
  const { direction, flashing, changeId } = useValueFlash(value, hold);
  const reduced = useReducedMotion();
  const text = format(value);
  const good = direction === goodDirection;

  const tone = flashing ? (good ? "text-led" : "text-accent") : "";
  const tint = good ? "bg-led/[0.14]" : "bg-accent/[0.16]";

  return (
    <span
      className={[
        "relative inline-grid grid-flow-col items-baseline gap-1.5 rounded-[3px] px-1 tabular-nums transition-colors duration-200",
        tone,
        className,
      ].join(" ")}
    >
      {direction && (
        <motion.span
          aria-hidden
          initial={{ opacity: 0 }}
          animate={{ opacity: flashing ? 1 : 0 }}
          transition={reduced ? INSTANT : flashing ? CELL : CLEAR}
          className={`pointer-events-none absolute inset-0 rounded-[3px] ${tint}`}
        />
      )}
      <span className="relative inline-grid overflow-hidden">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span
            key={changeId}
            initial={
              reduced
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: direction === "down" ? "-0.85em" : "0.85em",
                    filter: "blur(5px)",
                  }
            }
            animate={{ opacity: 1, y: "0em", filter: "blur(0px)" }}
            exit={
              reduced
                ? { opacity: 0, transition: INSTANT }
                : {
                    opacity: 0,
                    y: direction === "down" ? "0.7em" : "-0.7em",
                    filter: "blur(4px)",
                    transition: DROP,
                  }
            }
            transition={reduced ? INSTANT : ROLL}
            className={"col-start-1 row-start-1 "}
          >
            {text}
          </motion.span>
        </AnimatePresence>
      </span>
      <span
        aria-hidden
        className="relative grid size-[0.6em] place-items-center"
      >
        <AnimatePresence initial={false}>
          {flashing && direction && (
            <motion.svg
              key={`${changeId}-${direction}`}
              viewBox="0 0 256 256"
              fill="currentColor"
              initial={
                reduced
                  ? { opacity: 0 }
                  : {
                      opacity: 0,
                      scale: 0.4,
                      y: direction === "up" ? "0.3em" : "-0.3em",
                    }
              }
              animate={{ opacity: 1, scale: 1, y: "0em" }}
              exit={
                reduced
                  ? { opacity: 0, transition: INSTANT }
                  : { opacity: 0, scale: 0.8, transition: CLEAR }
              }
              transition={reduced ? INSTANT : POP}
              className="col-start-1 row-start-1 block size-full"
            >
              {GLYPH[direction]}
            </motion.svg>
          )}
        </AnimatePresence>
      </span>
    </span>
  );
}
