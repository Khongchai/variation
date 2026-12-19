"use client";

import { CodecControl } from "../codec-control/codec-control";
import { ExportButton } from "./ExportButton";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";
import { ExportControl } from "./export-control";

export function ExportHeaderButton() {
  const session = useSession();
  const orchestrator = useReactive(session.orchestrator);
  const state = useReactive(session.exporter.state);
  const kind = useReactive(session.codec.kind);
  return (
    <ExportButton
      label={`Export ${CodecControl.labelOf(kind)}`}
      progress={ExportControl.progressOf(state)}
      caption={
        state && state.rows.length > 1
          ? `${state.rows.filter((r) => r.progress >= 1).length}/${state.rows.length}`
          : undefined
      }
      disabled={!orchestrator}
      failed={ExportControl.failuresOf(state).length > 0}
      onClick={() => session.openFiles("export")}
    />
  );
}
