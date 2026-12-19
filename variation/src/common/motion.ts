import type { Transition } from "motion/react";

export const CELL = {
  type: "spring",
  stiffness: 520,
  damping: 34,
  mass: 0.45,
} as const;

export const CROSSFADE = {
  type: "spring",
  stiffness: 260,
  damping: 34,
  mass: 0.8,
} as const;

export const FILL = {
  type: "spring",
  stiffness: 210,
  damping: 34,
  mass: 0.9,
} as const;

export const ROLL = {
  type: "spring",
  stiffness: 460,
  damping: 32,
  mass: 0.55,
} as const;

export const POP = {
  type: "spring",
  stiffness: 640,
  damping: 22,
  mass: 0.7,
} as const;

export const LIFT = {
  type: "spring",
  stiffness: 380,
  damping: 26,
  mass: 0.7,
} as const;

export const GRAB = {
  type: "spring",
  stiffness: 700,
  damping: 46,
  mass: 0.5,
} as const;

export const CARRIAGE = { stiffness: 520, damping: 34, mass: 0.45 } as const;

export const INSTANT = { duration: 0 } as const;

export const CLEAR = { duration: 0.16, ease: [0.4, 0, 1, 1] } as const;

export const DROP = { duration: 0.14, ease: [0.4, 0, 1, 1] } as const;

export const SETTLE = {
  type: "spring",
  stiffness: 260,
  damping: 34,
  mass: 0.8,
} as const;

export const HEIGHT = { duration: 0.28, ease: [0.22, 1, 0.36, 1] } as const;

export const SETTLED_FLASH: Transition = {
  duration: 1.2,
  times: [0, 0.35, 1],
  ease: [0.2, 0.6, 0.3, 1],
};
