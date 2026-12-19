import { Analytics } from "@/lib/analytics";
import { CodecOrchestrator } from "@/lib/codec-orchestrator";
import { AudioExporter, ExportJob, ExportPool } from "@/lib/exporter";
import { PCMSourceFile } from "@/lib/pcm-source-file";
import { DecodedAudioSession } from "@/lib/pcm-source-file/opfs/entity/decoded-audio-session";
import { DecodedAudioStore } from "@/lib/pcm-source-file/opfs/store/decoded-audio-store";
import { ReactiveValue } from "@/lib/reactive-value";
import { CodecControl } from "../codec-control/codec-control";

export type ExportRow = {
  file: PCMSourceFile;
  progress: number;
  error?: string;
};

export type ExportState = {
  rows: ExportRow[];
  finished: boolean;
  unsaved: File[];
};

const MIME_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  opus: "audio/ogg",
  wav: "audio/wav",
  flac: "audio/flac",
};

const OBJECT_URL_LIFETIME_MS = 60_000;

const UNSUPPORTED_BROWSER_MESSAGE =
  "this browser can't save exported files. Update to iOS / Safari 26 or newer, or use Chrome, Edge or Firefox.";

export class ExportControl {
  readonly #orchestrator: ReactiveValue<CodecOrchestrator | null>;
  readonly #codec: CodecControl;
  public static progressOf(state: ExportState | null): number | null {
    if (!state || state.finished) return null;
    const sum = state.rows.reduce((acc, r) => acc + r.progress, 0);
    return sum / state.rows.length;
  }

  public static failuresOf(state: ExportState | null): ExportRow[] {
    return state?.finished ? state.rows.filter((r) => r.error) : [];
  }

  public readonly state = new ReactiveValue<ExportState | null>(null);

  public constructor(
    orchestrator: ReactiveValue<CodecOrchestrator | null>,
    codec: CodecControl,
  ) {
    this.#orchestrator = orchestrator;
    this.#codec = codec;
  }

  public get busy() {
    const state = this.state.value;
    return state !== null && !state.finished;
  }

  public clearFinished() {
    if (this.state.value?.finished) this.state.value = null;
  }

  public readonly exportFiles = async (targets: PCMSourceFile[]) => {
    const orchestrator = this.#orchestrator.value;
    if (!orchestrator || this.busy || targets.length === 0) return;
    const template = this.#codec.exportTemplate();
    const extension = this.#codec.kind.value;
    const savesInPlace = ExportControl.#canPickDirectory();
    let jobs: ExportJob[];
    try {
      if (!savesInPlace && !ExportControl.#canWriteScratchFiles()) {
        throw new Error(UNSUPPORTED_BROWSER_MESSAGE);
      }
      jobs = await ExportControl.#createJobs(
        savesInPlace
          ? await window.showDirectoryPicker()
          : await ExportControl.#scratchDirectory(),
        targets,
        extension,
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("Export could not start", error);
      this.state.value = {
        rows: targets.map((file) => ({
          file,
          progress: 1,
          error: `could not start: ${ExportControl.#messageOf(error)}`,
        })),
        finished: true,
        unsaved: [],
      };
      return;
    }
    Analytics.track("export_started", { codec: extension, files: jobs.length });
    const startedAt = performance.now();
    let failureCount = 0;
    const wasPlaying = orchestrator.player.isPlaying();
    if (wasPlaying) await orchestrator.player.pause();
    this.state.value = {
      rows: jobs.map((job) => ({ file: job.file, progress: 0 })),
      finished: false,
      unsaved: [],
    };
    let unsaved: File[] = [];
    const errors = new Map<PCMSourceFile, string>();
    try {
      const workers = AudioExporter.spawn(
        AudioExporter.laneCountFor(jobs.length),
        template,
      );
      const failures = await ExportPool.export(workers, jobs, (progress) => {
        this.state.value = {
          rows: jobs.map((job, i) => ({
            file: job.file,
            progress: progress[i],
          })),
          finished: false,
          unsaved: [],
        };
      });
      for (const failure of failures) {
        console.error(`Export failed for ${failure.file.name}`, failure.error);
        errors.set(failure.file, ExportControl.#messageOf(failure.error));
      }
      if (!savesInPlace) {
        const failed = new Set(failures.map((f) => f.file));
        unsaved = await Promise.all(
          jobs
            .filter((job) => !failed.has(job.file))
            .map((job) => ExportControl.#typedFileOf(job.handle, extension)),
        );
      }
    } catch (error) {
      console.error("Export failed", error);
      unsaved = [];
      for (const job of jobs) {
        if (!errors.has(job.file)) {
          errors.set(job.file, ExportControl.#messageOf(error));
        }
      }
    } finally {
      failureCount = errors.size;
      Analytics.track("export_finished", {
        codec: extension,
        files: jobs.length,
        failures: failureCount,
        seconds: (performance.now() - startedAt) / 1000,
      });
      this.state.value = {
        rows: jobs.map((job) => ({
          file: job.file,
          progress: 1,
          error: errors.get(job.file),
        })),
        finished: true,
        unsaved,
      };
      if (wasPlaying) await orchestrator.player.play();
    }
  };

  public readonly save = () => {
    const files = this.state.value?.unsaved ?? [];
    if (files.length === 0) return;
    if (files.length > 1 && navigator.canShare?.({ files })) {
      navigator.share({ files }).catch(() => {});
      return;
    }
    for (const file of files) ExportControl.#download(file);
  };

  static #messageOf(error: unknown) {
    return error instanceof Error ? error.message : String(error);
  }

  static #canWriteScratchFiles() {
    return (
      typeof FileSystemFileHandle !== "undefined" &&
      typeof FileSystemFileHandle.prototype.createWritable === "function"
    );
  }

  static #canPickDirectory() {
    return typeof window.showDirectoryPicker === "function";
  }

  static async #scratchDirectory() {
    const store = await DecodedAudioStore.open();
    return store.freshExportsDirectoryOf(await DecodedAudioSession.claim());
  }

  static async #typedFileOf(handle: FileSystemFileHandle, extension: string) {
    const file = await handle.getFile();
    return new File([file], file.name, { type: MIME_TYPES[extension] ?? "" });
  }

  static #download(file: File) {
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), OBJECT_URL_LIFETIME_MS);
  }

  static async #createJobs(
    dir: FileSystemDirectoryHandle,
    targets: PCMSourceFile[],
    extension: string,
  ): Promise<ExportJob[]> {
    const taken = new Set<string>();
    const jobs: ExportJob[] = [];
    for (const file of targets) {
      const base = file.name.replace(/\.[^.]+$/, "");
      let name = `${base}.${extension}`;
      for (let n = 2; taken.has(name); n++) {
        name = `${base} (${n}).${extension}`;
      }
      taken.add(name);
      jobs.push({
        file,
        handle: await dir.getFileHandle(name, { create: true }),
      });
    }
    return jobs;
  }
}
