"use client";

import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";

export function DropOverlay() {
  const dragOver = useReactive(useSession().library.dragOver);
  if (!dragOver) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-3 rounded-[3px] border-2 border-dashed border-accent bg-accent/10"
    />
  );
}
