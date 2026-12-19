"use client";

import { CodecControl } from "../codec-control/codec-control";
import { Transport } from "./Transport";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";

export function PlaybackDock() {
  const session = useSession();
  const active = useReactive(session.active);
  const orchestrator = useReactive(session.orchestrator);
  const files = useReactive(session.library.files);
  const playing = useReactive(session.playing);
  const switching = useReactive(session.switching);
  const applying = useReactive(session.codec.applying);
  const comparing = useReactive(session.codec.comparing);
  const kind = useReactive(session.codec.kind);
  if (!active || !orchestrator) return null;
  return (
    <div className="relative m-3 lg:absolute lg:inset-x-4 lg:bottom-4 lg:m-0">
      <Transport
        file={active}
        files={files}
        orchestrator={orchestrator}
        playing={playing}
        switching={switching}
        onPlay={session.play}
        onPause={session.pause}
        onOpenFiles={() => session.openFiles("manage")}
        onStep={session.stepTrack}
        canCompare={!applying && !switching}
        comparing={comparing}
        onCompareStart={session.codec.compareStart}
        onCompareEnd={session.codec.compareEnd}
        codecLabel={CodecControl.labelOf(kind)}
      />
    </div>
  );
}
