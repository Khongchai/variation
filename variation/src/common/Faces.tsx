"use client";

import { motion, useReducedMotion } from "motion/react";
import { ReactNode } from "react";
import { CROSSFADE, INSTANT } from "./motion";

export function Faces<K extends string>({
  active,
  faces,
  className = "",
  faceClassName = "",
}: {
  active: K | null;
  faces: Array<{ key: K; node: ReactNode }>;
  className?: string;
  faceClassName?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <span className={`relative inline-grid align-top ${className}`}>
      {faces.map((f) => {
        const on = f.key === active;
        return (
          <motion.span
            key={f.key}
            aria-hidden={!on || undefined}
            initial={false}
            animate={
              on
                ? { opacity: 1, y: 0, filter: "blur(0px)" }
                : { opacity: 0, y: 3, filter: "blur(3px)" }
            }
            transition={reduced ? INSTANT : CROSSFADE}
            className={[
              "col-start-1 row-start-1 whitespace-nowrap",
              on ? "" : "pointer-events-none select-none",
              faceClassName,
            ].join(" ")}
          >
            {f.node}
          </motion.span>
        );
      })}
    </span>
  );
}
