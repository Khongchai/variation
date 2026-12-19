import { Analytics } from "@/lib/analytics";
import { DemoAudio, DemoTrack } from "@/lib/demo-audio";
import { ImportProgress, ImportProgressState } from "@/lib/import-progress";
import { createPcmSourceFiles, PCMSourceFile } from "@/lib/pcm-source-file";
import { ReactiveValue } from "@/lib/reactive-value";

const IMPORT_INDICATOR_DELAY_MS = 150;

export type ImportNotice = { text: string; detail: string };

export type ConvertingStage = "downloading" | "preparing";

export type ConvertingRow = {
  id: string;
  name: string;
  stage: ConvertingStage;
  progress: number;
};

export class FileLibrary {
  public readonly files = new ReactiveValue<PCMSourceFile[]>([]);
  public readonly importState = new ReactiveValue<ImportProgressState | null>(
    null,
  );
  public readonly importNotice = new ReactiveValue<ImportNotice | null>(null);
  public readonly converting = new ReactiveValue<ConvertingRow[]>([]);
  public readonly dragOver = new ReactiveValue(false);

  readonly #importProgress = new ImportProgress(
    (state) => (this.importState.value = state),
    IMPORT_INDICATOR_DELAY_MS,
  );
  #generation = 0;

  public async import(dropped: File[]): Promise<PCMSourceFile[]> {
    const known = new Set(this.files.value.map((f) => f.id));
    const picked = dropped.filter((f) => !known.has(PCMSourceFile.idOf(f)));
    if (picked.length === 0) return [];
    const generation = this.#generation;
    const isCurrent = () => generation === this.#generation;
    const batch = this.#importProgress.begin(picked.length);
    const batchIds = new Set(picked.map((f) => PCMSourceFile.idOf(f)));
    this.importNotice.value = null;
    try {
      const { sources, rejected } = await createPcmSourceFiles(picked, {
        onProgress: (file, progress) => {
          if (isCurrent()) this.#setConverting(file, progress);
        },
        onFileDone: (file) => {
          batch.step();
          const id = PCMSourceFile.idOf(file);
          this.converting.value = this.converting.value.filter(
            (row) => row.id !== id,
          );
        },
      });
      if (!isCurrent()) return [];
      if (rejected.length > 0) {
        this.importNotice.value = {
          text: `skipped ${rejected.length}`,
          detail: rejected
            .map(({ file, reason }) => `${file.name}: ${reason}`)
            .join("\n"),
        };
      }
      return this.#append(sources);
    } catch (error) {
      if (isCurrent()) {
        this.importNotice.value = {
          text: "couldn't read files",
          detail: error instanceof Error ? error.message : String(error),
        };
      }
      return [];
    } finally {
      batch.end();
      this.converting.value = this.converting.value.filter(
        (row) => !batchIds.has(row.id),
      );
    }
  }

  public async importDemo(track: DemoTrack): Promise<PCMSourceFile[]> {
    const generation = this.#generation;
    const isCurrent = () => generation === this.#generation;
    const downloadId = `demo/${track.name}`;
    const row = (progress: number): ConvertingRow => ({
      id: downloadId,
      name: track.name,
      stage: "downloading",
      progress,
    });
    this.importNotice.value = null;
    this.converting.value = [...this.converting.value, row(0)];
    let file: File;
    try {
      file = await DemoAudio.download(track, (progress) => {
        if (!isCurrent()) return;
        this.converting.value = this.converting.value.map((r) =>
          r.id === downloadId ? row(progress) : r,
        );
      });
    } catch (error) {
      if (isCurrent()) {
        this.converting.value = this.converting.value.filter(
          (r) => r.id !== downloadId,
        );
        this.importNotice.value = {
          text: "couldn't download demo",
          detail: `${track.name}: ${error instanceof Error ? error.message : String(error)}`,
        };
      }
      return [];
    }
    if (!isCurrent()) return [];
    Analytics.track("demo_picked", { name: track.name });
    const importId = PCMSourceFile.idOf(file);
    this.converting.value = this.converting.value.map((r) =>
      r.id === downloadId
        ? { id: importId, name: file.name, stage: "preparing", progress: 0 }
        : r,
    );
    try {
      return await this.import([file]);
    } finally {
      this.converting.value = this.converting.value.filter(
        (r) => r.id !== importId,
      );
    }
  }

  public setDragOver(over: boolean) {
    if (this.dragOver.value !== over) this.dragOver.value = over;
  }

  public remove(target: PCMSourceFile) {
    this.files.value = this.files.value.filter((f) => f !== target);
  }

  public clear() {
    this.#generation++;
    this.importNotice.value = null;
    this.converting.value = [];
    this.files.value = [];
  }

  public dispose() {
    this.#importProgress.dispose();
  }

  #append(incoming: PCMSourceFile[]): PCMSourceFile[] {
    const current = this.files.value;
    const known = new Set(current.map((f) => f.id));
    const fresh = incoming.filter((f) => !known.has(f.id));
    if (fresh.length === 0) return [];
    const next = [...current, ...fresh];
    Analytics.track("files_added", { count: fresh.length, total: next.length });
    this.files.value = next;
    return fresh;
  }

  #setConverting(file: File, progress: number) {
    const id = PCMSourceFile.idOf(file);
    const rows = this.converting.value;
    this.converting.value = rows.some((row) => row.id === id)
      ? rows.map((row) => (row.id === id ? { ...row, progress } : row))
      : [...rows, { id, name: file.name, stage: "preparing", progress }];
  }
}
