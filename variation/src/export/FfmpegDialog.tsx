"use client";

import { FfmpegRecipe } from "@/lib/ffmpeg-command";
import { useEffect, useRef, useState } from "react";
import { Faces } from "../common/Faces";

const COPIED_HOLD_MS = 1400;

export function FfmpegDialog({
  open,
  codecLabel,
  recipe,
  onClose,
  onCopied,
}: {
  open: boolean;
  codecLabel: string;
  recipe: FfmpegRecipe | null;
  onClose: () => void;
  onCopied?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), COPIED_HOLD_MS);
    return () => window.clearTimeout(id);
  }, [copied]);

  const copy = async () => {
    if (!recipe) return;
    try {
      await navigator.clipboard.writeText(recipe.command);
      setCopied(true);
      onCopied?.();
    } catch {
      setCopied(false);
    }
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fl-panel m-auto w-[min(40rem,calc(100vw-2rem))] overflow-hidden p-0 text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <header className="fl-titlebar flex h-8 items-center justify-between px-3">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-foreground/90">
          FFmpeg equivalent
        </span>
        <span className="font-mono text-[10.5px] text-muted">
          {codecLabel} · current settings
        </span>
      </header>

      <div className="fl-grid flex flex-col gap-3 p-3">
        <pre className="fl-lcd max-h-[40vh] overflow-auto whitespace-pre-wrap break-all px-3 py-2.5 font-mono text-[12px] leading-relaxed">
          {recipe?.command ?? "Load a file first."}
        </pre>
        {recipe && recipe.notes.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-[12px] leading-relaxed text-foreground/85">
            {recipe.notes.map((note) => (
              <li key={note} className="flex gap-2">
                <span
                  aria-hidden
                  className="fl-led fl-led-orange mt-[5px] shrink-0"
                />
                <span>{note}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="fl-titlebar flex h-10 items-center justify-end gap-2 px-3">
        <button
          type="button"
          onClick={onClose}
          className="fl-btn inline-flex h-7 items-center px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] text-foreground"
        >
          Close
        </button>
        <button
          type="button"
          disabled={!recipe}
          onClick={() => void copy()}
          className="fl-lit inline-flex h-7 min-w-[7rem] items-center justify-center rounded-[3px] border border-[#1a1208] px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] disabled:cursor-not-allowed disabled:opacity-40"
        >
          <Faces
            active={copied ? "copied" : "copy"}
            className="justify-items-center"
            faces={[
              { key: "copy", node: "Copy command" },
              { key: "copied", node: "Copied" },
            ]}
          />
        </button>
      </footer>
    </dialog>
  );
}
