"use client";

import { CodecPrefetch } from "@/lib/codec-prefetch";
import { OPFSFile } from "@/lib/pcm-source-file";
import { useEffect, useState } from "react";
import { CodecSidebar } from "../codec-control/CodecSidebar";
import { DropOverlay } from "../files/DropOverlay";
import { DropZone } from "../files/DropZone";
import { EmptyState } from "../files/EmptyState";
import { SessionFilesDialog } from "../files/SessionFilesDialog";
import { AppHeader } from "../header/AppHeader";
import { PlaybackDock } from "../playback/PlaybackDock";
import { SessionProvider } from "../session/session-context";
import { VariationSession } from "../session/variation-session";
import { SpectrogramView } from "../visualization/SpectrogramView";
import { AudioBufferDebugRing } from "./AudioBufferDebugRing";

export default function Home() {
  const [session] = useState(() => new VariationSession());

  useEffect(() => () => session.dispose(), [session]);

  useEffect(() => {
    void CodecPrefetch.start();
    OPFSFile.sweepAbandoned().catch((error) =>
      console.warn("Could not clear old decoded audio", error),
    );
  }, []);

  return (
    <SessionProvider session={session}>
      <DropZone className="grid min-h-dvh grid-cols-[minmax(0,1fr)] grid-rows-[auto_1fr] bg-background text-foreground lg:h-dvh">
        <AppHeader />
        <div className="grid min-h-0 grid-cols-1 lg:grid-cols-[1fr_400px]">
          <section className="relative flex min-h-80 flex-col justify-end bg-lcd max-lg:min-h-[30rem]">
            <SpectrogramView />
            <EmptyState />
            <DropOverlay />
            <PlaybackDock />
          </section>
          <CodecSidebar />
        </div>
        <SessionFilesDialog />
        {process.env.NEXT_PUBLIC_AUDIO_BUFFER_DEBUG === "true" && (
          <AudioBufferDebugRing />
        )}
      </DropZone>
    </SessionProvider>
  );
}
