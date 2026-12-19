"use client";

import { CodecControl } from "../codec-control/codec-control";
import { useSession } from "../session/session-context";
import { useReactive } from "../session/use-reactive";
import { FilesDialog } from "./FilesDialog";

export function SessionFilesDialog() {
  const session = useSession();
  const { open, mode } = useReactive(session.filesDialog);
  const files = useReactive(session.library.files);
  const converting = useReactive(session.library.converting);
  const active = useReactive(session.active);
  const switching = useReactive(session.switching);
  const exportState = useReactive(session.exporter.state);
  const kind = useReactive(session.codec.kind);
  return (
    <FilesDialog
      open={open}
      mode={mode}
      files={files}
      converting={converting}
      activeFile={active}
      exportLabel={`Export ${CodecControl.labelOf(kind)}`}
      exportState={mode === "export" ? exportState : null}
      onClose={session.closeFiles}
      onAdd={(picked) => void session.addPickedFiles(picked)}
      onPick={session.pick}
      onRemove={session.remove}
      onClear={() => void session.clear()}
      switching={switching}
      onExport={(targets) => void session.exporter.exportFiles(targets)}
      onSave={session.exporter.save}
    />
  );
}
