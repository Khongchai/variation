"use client";

import { Analytics } from "@/lib/analytics";
import { FfmpegCommand } from "@/lib/ffmpeg-command";
import { useState } from "react";
import { CodecControl } from "../codec-control/codec-control";
import { FfmpegDialog } from "./FfmpegDialog";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";

export function FfmpegButton() {
  const session = useSession();
  const [open, setOpen] = useState(false);
  const orchestrator = useReactive(session.orchestrator);
  return (
    <>
      <button
        type="button"
        disabled={!orchestrator}
        onClick={() => {
          Analytics.track("ffmpeg_opened", { codec: session.codec.kind.value });
          setOpen(true);
        }}
        className="fl-btn inline-flex h-7 items-center justify-center px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] text-foreground disabled:cursor-not-allowed disabled:opacity-40 max-sm:flex-1"
      >
        FFmpeg
      </button>
      <FfmpegRecipeDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function FfmpegRecipeDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const session = useSession();
  const orchestrator = useReactive(session.orchestrator);
  const active = useReactive(session.active);
  const kind = useReactive(session.codec.kind);
  const mp3 = useReactive(session.codec.mp3);
  const opus = useReactive(session.codec.opus);
  const wav = useReactive(session.codec.wav);
  const flac = useReactive(session.codec.flac);
  const recipe =
    open && orchestrator && active
      ? FfmpegCommand.for(
          CodecControl.exportCodecOf(
            kind,
            mp3,
            opus,
            wav,
            flac,
            orchestrator.sampleRate,
          ),
          active.name,
        )
      : null;
  return (
    <FfmpegDialog
      open={open}
      codecLabel={CodecControl.labelOf(kind)}
      recipe={recipe}
      onClose={onClose}
      onCopied={() => Analytics.track("ffmpeg_copied", { codec: kind })}
    />
  );
}
