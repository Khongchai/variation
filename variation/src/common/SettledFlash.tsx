"use client";

import { motion, useReducedMotion } from "motion/react";
import { INSTANT, SETTLED_FLASH } from "./motion";

export function SettledFlash({ tick, busy }: { tick: number; busy: boolean }) {
  const reduced = useReducedMotion();
  if (tick === 0 || busy) return null;
  return (
    <motion.div
      key={tick}
      aria-hidden
      className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[inset_0_0_0_1px_var(--accent)]"
      initial={{ opacity: 1 }}
      animate={{ opacity: [1, 1, 0] }}
      transition={reduced ? INSTANT : SETTLED_FLASH}
    />
  );
}
