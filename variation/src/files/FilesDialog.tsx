"use client";

import { useEffect, useRef, useState } from "react";
import { PCMSourceFile } from "@/lib/pcm-source-file";
import {
  ExportControl,
  ExportRow,
  ExportState,
} from "../export/export-control";
import { ConvertingRow } from "./file-library";
import { FilesDialogMode } from "../session/variation-session";
import { formatBytes } from "../common/format";

const ACCEPT = [
  ".wav",
  ".flac",
  ".mp3",
  ".ogg",
  ".opus",
  "audio/wav",
  "audio/x-wav",
  "audio/flac",
  "audio/x-flac",
  "audio/mpeg",
  "audio/ogg",
  "audio/opus",
].join(",");

function fileKey(file: PCMSourceFile) {
  return file.id;
}

function CheckBox({
  checked,
  indeterminate = false,
  lit = false,
}: {
  checked: boolean;
  indeterminate?: boolean;
  lit?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={[
        "grid h-4 w-4 shrink-0 place-items-center rounded-[3px] border",
        lit ? "border-black/30 bg-black/15" : "fl-well border-black/40",
        checked || indeterminate
          ? lit
            ? "text-current"
            : "text-accent"
          : "text-transparent",
      ].join(" ")}
    >
      {indeterminate && !checked ? (
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path
            d="M2 5h6"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
          <path
            d="M2 5.2 4.1 7.3 8 3.2"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </span>
  );
}

function RowContent({
  file,
  active,
  lit,
  showCheck,
  checked,
}: {
  file: PCMSourceFile;
  active: boolean;
  lit: boolean;
  showCheck: boolean;
  checked: boolean;
}) {
  return (
    <>
      <span
        aria-hidden
        className={["fl-led shrink-0", active ? "fl-led-green" : ""].join(" ")}
      />
      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">
        {file.name}
      </span>
      <span
        className={[
          "shrink-0 font-mono text-[11px]",
          lit ? "opacity-80" : "text-muted",
        ].join(" ")}
      >
        {formatBytes(file.originalSize)}
      </span>
      {showCheck && <CheckBox checked={checked} lit={lit} />}
    </>
  );
}

function ConvertingRowContent({
  row,
  lit,
}: {
  row: ConvertingRow;
  lit: boolean;
}) {
  return (
    <>
      <span aria-hidden className="fl-led shrink-0" />
      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium">
        {row.name}
      </span>
      <span
        className={[
          "shrink-0 font-mono text-[11px]",
          lit ? "opacity-80" : "text-muted",
        ].join(" ")}
      >
        {row.stage} {Math.round(row.progress * 100)}%
      </span>
    </>
  );
}

export function FilesDialog({
  open,
  mode,
  files,
  converting,
  activeFile,
  exportLabel,
  exportState,
  onClose,
  onAdd,
  onPick,
  onRemove,
  onClear,
  switching,
  onExport,
  onSave,
}: {
  open: boolean;
  mode: FilesDialogMode;
  files: PCMSourceFile[];
  converting: ConvertingRow[];
  activeFile: PCMSourceFile | null;
  exportLabel: string;
  exportState: ExportState | null;
  onClose: () => void;
  onAdd: (files: File[]) => void;
  onPick: (file: PCMSourceFile) => void;
  onRemove: (file: PCMSourceFile) => void;
  onClear: () => void;
  switching: boolean;
  onExport: (files: PCMSourceFile[]) => void;
  onSave: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [over, setOver] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(() => new Set());
  const exporting = mode === "export";
  const busy = exporting && exportState !== null;
  const finished = exportState?.finished === true;
  const unsavedCount = exportState?.unsaved.length ?? 0;
  const failures = ExportControl.failuresOf(exportState);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);

  const [seenOpen, setSeenOpen] = useState(open);
  if (open !== seenOpen) {
    setSeenOpen(open);
    if (open && exporting) {
      setChecked(new Set(activeFile ? [fileKey(activeFile)] : []));
    }
  }

  const rowFor = (file: PCMSourceFile): ExportRow | undefined =>
    exportState?.rows.find((r) => r.file === file);
  const isIncluded = (file: PCMSourceFile) =>
    busy ? rowFor(file) !== undefined : checked.has(fileKey(file));

  const selected = files.filter(isIncluded);
  const allChecked = files.length > 0 && selected.length === files.length;
  const someChecked = selected.length > 0 && !allChecked;
  const doneCount =
    exportState?.rows.filter((r) => r.progress >= 1).length ?? 0;

  const toggle = (file: PCMSourceFile) => {
    const key = fileKey(file);
    const next = new Set(checked);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setChecked(next);
  };

  const toggleAll = () => {
    setChecked(allChecked ? new Set() : new Set(files.map(fileKey)));
  };

  const headerRight = () => {
    if (!exporting) {
      return (
        <span className="font-mono text-[10.5px] text-muted">
          {converting.length > 0
            ? `${converting.some((row) => row.stage === "downloading") ? "downloading" : "preparing"} ${converting.length}${files.length > 0 ? ` · ${files.length} loaded` : ""}`
            : files.length === 0
              ? "none loaded"
              : `${files.length} loaded · pick one to play`}
        </span>
      );
    }
    if (busy && exportState) {
      return (
        <span
          className={[
            "font-mono text-[10.5px]",
            failures.length > 0
              ? "text-fault"
              : finished
                ? "text-led"
                : "text-accent",
          ].join(" ")}
        >
          {failures.length > 0
            ? `${failures.length} of ${exportState.rows.length} failed`
            : finished
              ? `exported ${exportState.rows.length} ${exportState.rows.length === 1 ? "file" : "files"}`
              : `exporting ${doneCount}/${exportState.rows.length}`}
        </span>
      );
    }
    return (
      <button
        type="button"
        role="checkbox"
        aria-checked={allChecked ? true : someChecked ? "mixed" : false}
        disabled={files.length === 0}
        onClick={toggleAll}
        className="inline-flex h-6 cursor-pointer items-center gap-2 rounded-[3px] px-1.5 font-mono text-[10.5px] text-muted outline-none hover:text-foreground focus-visible:shadow-[inset_0_0_0_1px_var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
      >
        {selected.length}/{files.length} selected · all
        <CheckBox checked={allChecked} indeterminate={someChecked} />
      </button>
    );
  };

  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fl-panel m-auto w-[min(32rem,calc(100vw-2rem))] overflow-hidden p-0 text-foreground backdrop:bg-black/60 backdrop:backdrop-blur-sm"
    >
      <header className="fl-titlebar flex h-8 items-center justify-between px-3">
        <span className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-foreground/90">
          {exporting ? "Export files" : "Files"}
        </span>
        {headerRight()}
      </header>

      <div
        onDragOver={(e) => {
          if (busy) return;
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setOver(false);
        }}
        onDrop={(e) => {
          if (busy) return;
          e.preventDefault();
          setOver(false);
          onAdd(Array.from(e.dataTransfer.files ?? []));
        }}
        className={[
          "fl-grid flex max-h-[60vh] flex-col gap-2 overflow-y-auto p-3 transition-colors duration-200",
          over ? "bg-accent/10" : "",
        ].join(" ")}
      >
        {files.length === 0 && (exporting || converting.length === 0) ? (
          <div
            className={[
              "fl-well flex h-32 items-center justify-center rounded-[3px] border-2 border-dashed text-[13px] text-muted",
              over ? "border-accent" : "border-black/40",
            ].join(" ")}
          >
            Drop or select files here
          </div>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {files.map((file) => {
              const active = file === activeFile;
              const included = isIncluded(file);
              const row = busy ? rowFor(file) : undefined;
              const lit = exporting ? included && !busy : active;
              return (
                <li key={fileKey(file)} className="flex items-stretch gap-1.5">
                  <button
                    type="button"
                    role={exporting && !busy ? "checkbox" : undefined}
                    aria-checked={exporting && !busy ? included : undefined}
                    disabled={busy}
                    onClick={() => (exporting ? toggle(file) : onPick(file))}
                    aria-current={active || undefined}
                    className={[
                      "relative flex h-9 min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-[3px] px-3 text-left outline-none focus-visible:shadow-[inset_0_0_0_1px_var(--accent)]",
                      lit ? "fl-lit" : "fl-btn text-foreground",
                      busy && !row ? "opacity-40" : "",
                    ].join(" ")}
                  >
                    <RowContent
                      file={file}
                      active={active}
                      lit={lit}
                      showCheck={exporting}
                      checked={included}
                    />
                    {row && (
                      <span
                        aria-hidden
                        role="progressbar"
                        aria-valuenow={Math.round(row.progress * 100)}
                        className={[
                          "absolute inset-0 flex items-center gap-3 px-3 transition-[clip-path] duration-300 ease-out",
                          row.error
                            ? "fl-lit-red"
                            : finished
                              ? "fl-lit-green"
                              : "fl-lit",
                        ].join(" ")}
                        style={{
                          clipPath: `inset(0 ${(1 - row.progress) * 100}% 0 0)`,
                        }}
                      >
                        <RowContent
                          file={file}
                          active={active}
                          lit
                          showCheck
                          checked
                        />
                      </span>
                    )}
                  </button>
                  {!exporting && (
                    <button
                      type="button"
                      aria-label={`Remove ${file.name}`}
                      title="Remove"
                      disabled={switching}
                      onClick={() => onRemove(file)}
                      className="fl-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-[3px] text-muted outline-none hover:text-foreground focus-visible:shadow-[inset_0_0_0_1px_var(--accent)] disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <svg
                        width="11"
                        height="11"
                        viewBox="0 0 11 11"
                        fill="none"
                        aria-hidden
                      >
                        <path
                          d="M2 2l7 7M9 2l-7 7"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        />
                      </svg>
                    </button>
                  )}
                </li>
              );
            })}
            {!exporting &&
              converting.map((row) => (
                <li key={row.id} className="flex items-stretch gap-1.5">
                  <div
                    role="progressbar"
                    aria-label={`${row.stage === "downloading" ? "Downloading" : "Preparing"} ${row.name}`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(row.progress * 100)}
                    className="fl-btn relative flex h-9 min-w-0 flex-1 items-center gap-3 overflow-hidden rounded-[3px] px-3 text-foreground"
                  >
                    <ConvertingRowContent row={row} lit={false} />
                    <span
                      aria-hidden
                      className="fl-lit absolute inset-0 flex items-center gap-3 px-3 transition-[clip-path] duration-300 ease-out"
                      style={{
                        clipPath: `inset(0 ${(1 - row.progress) * 100}% 0 0)`,
                      }}
                    >
                      <ConvertingRowContent row={row} lit />
                    </span>
                  </div>
                  <span aria-hidden className="h-9 w-9 shrink-0" />
                </li>
              ))}
          </ul>
        )}
        {failures.length > 0 && (
          <ul
            role="alert"
            className="fl-well flex flex-col gap-1 rounded-[3px] p-2.5 font-mono text-[11px] text-fault"
          >
            {failures.map((row) => (
              <li key={fileKey(row.file)} className="break-words">
                {row.file.name}: {row.error}
              </li>
            ))}
          </ul>
        )}
      </div>

      <footer className="fl-titlebar flex h-10 items-center justify-between gap-2 px-3">
        <label
          className={[
            "fl-lit inline-flex h-7 items-center rounded-[3px] border border-[#1a1208] px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em]",
            busy ? "cursor-not-allowed opacity-40" : "cursor-pointer",
          ].join(" ")}
        >
          Add files
          <input
            type="file"
            accept={ACCEPT}
            multiple
            disabled={busy}
            className="hidden"
            onChange={(e) => {
              onAdd(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </label>
        <div className="flex items-center gap-2">
          {!exporting && (
            <button
              type="button"
              disabled={files.length === 0 || switching}
              onClick={onClear}
              className="fl-btn inline-flex h-7 items-center px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] text-foreground disabled:cursor-not-allowed disabled:opacity-40"
            >
              Clear all
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="fl-btn inline-flex h-7 items-center px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] text-foreground"
          >
            {exporting && !busy ? "Cancel" : "Close"}
          </button>
          {exporting && !busy && (
            <button
              type="button"
              disabled={selected.length === 0}
              onClick={() => onExport(selected)}
              className="fl-lit inline-flex h-7 items-center rounded-[3px] border border-[#1a1208] px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {exportLabel}
              {selected.length > 1 ? ` · ${selected.length}` : ""}
            </button>
          )}
          {finished && unsavedCount > 0 && (
            <button
              type="button"
              onClick={onSave}
              className="fl-lit inline-flex h-7 items-center rounded-[3px] border border-[#1a1208] px-3 text-[12.5px] font-semibold uppercase tracking-[0.05em]"
            >
              Save{unsavedCount > 1 ? ` · ${unsavedCount}` : ""}
            </button>
          )}
        </div>
      </footer>
    </dialog>
  );
}
