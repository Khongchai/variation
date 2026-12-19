"use client";

import { DemoPicker } from "./DemoPicker";
import { Pitch } from "./Pitch";
import { IdleTransport } from "../playback/Transport";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";

export function EmptyState() {
  const session = useSession();
  const active = useReactive(session.active);
  const converting = useReactive(session.library.converting);
  if (active) return null;
  return (
    <>
      <div className="relative lg:absolute lg:inset-0 lg:overflow-y-auto lg:pb-20">
        <div className="flex min-h-full w-full flex-col items-center justify-center gap-3 p-3 lg:p-6">
          <Pitch />
          <DemoPicker
            converting={converting}
            onDemo={(track) => void session.addDemo(track)}
            onOpenFiles={() => session.openFiles("manage")}
          />
        </div>
      </div>
      <div className="relative m-3 mt-0 lg:absolute lg:inset-x-4 lg:bottom-4 lg:m-0">
        <IdleTransport />
      </div>
    </>
  );
}
