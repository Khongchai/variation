import { Analytics } from "@/lib/analytics";
import { CodecOrchestrator } from "@/lib/codec-orchestrator";
import { DemoTrack } from "@/lib/demo-audio";
import { PCMSourceFile } from "@/lib/pcm-source-file";
import { ReactiveValue } from "@/lib/reactive-value";
import { TrackSwitcher } from "@/lib/track-switcher";
import { CodecControl } from "../codec-control/codec-control";
import { SizeEstimator } from "../codec-control/size-estimator";
import { ExportControl } from "../export/export-control";
import { FileLibrary } from "../files/file-library";

const ANALYSER_FFT_SIZE = 4096;
const ANALYSER_SMOOTHING = 0.5;

export type FilesDialogMode = "manage" | "export";

export type FilesDialogState = { open: boolean; mode: FilesDialogMode };

export class VariationSession {
  public readonly orchestrator = new ReactiveValue<CodecOrchestrator | null>(
    null,
  );
  public readonly analyser = new ReactiveValue<AnalyserNode | null>(null);
  public readonly active = new ReactiveValue<PCMSourceFile | null>(null);
  public readonly playing = new ReactiveValue(false);
  public readonly switching = new ReactiveValue(false);
  public readonly filesDialog = new ReactiveValue<FilesDialogState>({
    open: false,
    mode: "manage",
  });

  public readonly library = new FileLibrary();
  public readonly codec = new CodecControl(this.orchestrator);
  public readonly exporter = new ExportControl(this.orchestrator, this.codec);
  public readonly estimator = new SizeEstimator(this.orchestrator, this.codec);

  #loadToken = 0;
  #unsubscribeOrchestrator: (() => void) | null = null;

  public dispose() {
    this.library.dispose();
    this.estimator.cancelPending();
  }

  public readonly addPickedFiles = async (dropped: File[]) => {
    this.#loadFirstIfIdle(await this.library.import(dropped));
  };

  public readonly addDemo = async (track: DemoTrack) => {
    this.#loadFirstIfIdle(await this.library.importDemo(track));
  };

  public readonly pick = (next: PCMSourceFile) => {
    this.#hideFilesDialog();
    if (next === this.active.value || this.switching.value) return;
    const orchestrator = this.orchestrator.value;
    if (orchestrator) {
      void this.#switchTrack(orchestrator, next);
      return;
    }
    void this.#load(next);
  };

  public readonly stepTrack = (delta: number) => {
    const active = this.active.value;
    const files = this.library.files.value;
    if (!active || files.length < 2) return;
    const index = files.indexOf(active);
    this.pick(files[(index + delta + files.length) % files.length]);
  };

  public readonly remove = (target: PCMSourceFile) => {
    if (this.switching.value) return;
    const files = this.library.files.value;
    const remaining = files.filter((f) => f !== target);
    if (remaining.length === 0) {
      void this.clear();
      return;
    }
    this.library.remove(target);
    if (target !== this.active.value) return;
    const next =
      remaining[Math.min(files.indexOf(target), remaining.length - 1)];
    const orchestrator = this.orchestrator.value;
    if (orchestrator) {
      void this.#switchTrack(
        orchestrator,
        next,
        orchestrator.player.isPlaying(),
      );
    } else {
      void this.#load(next);
    }
  };

  public readonly clear = async () => {
    const current = this.orchestrator.value;
    this.#loadToken++;
    this.library.clear();
    this.active.value = null;
    this.#release();
    if (current) {
      await current.player.pause();
      await current.dispose();
    }
  };

  public readonly play = () => {
    const orchestrator = this.orchestrator.value;
    if (!orchestrator) return;
    Analytics.track("playback_started", { codec: this.codec.kind.value });
    void orchestrator.player.play();
  };

  public readonly pause = () => {
    void this.orchestrator.value?.player.pause();
  };

  public readonly openFiles = (mode: FilesDialogMode) => {
    this.exporter.clearFinished();
    this.filesDialog.value = { open: true, mode };
  };

  public readonly closeFiles = () => {
    this.#hideFilesDialog();
    this.exporter.clearFinished();
  };

  #loadFirstIfIdle(fresh: PCMSourceFile[]) {
    if (fresh.length === 0 || this.active.value) return;
    this.#hideFilesDialog();
    void this.#load(fresh[0]);
  }

  #hideFilesDialog() {
    if (!this.filesDialog.value.open) return;
    this.filesDialog.value = { ...this.filesDialog.value, open: false };
  }

  async #load(next: PCMSourceFile) {
    const token = ++this.#loadToken;
    const current = this.orchestrator.value;
    this.active.value = next;
    this.#release();
    if (current) {
      await current.player.pause();
      await current.dispose();
    }
    const { orchestrator, analyser } = await this.#build(next);
    if (token !== this.#loadToken) {
      void orchestrator.dispose();
      return;
    }
    this.#adopt(orchestrator, analyser, next);
  }

  async #switchTrack(
    from: CodecOrchestrator,
    next: PCMSourceFile,
    autoplay = true,
  ) {
    Analytics.track("track_switched", {
      total: this.library.files.value.length,
    });
    this.switching.value = true;
    try {
      const { orchestrator, analyser } = await this.#build(next);
      if (from.player.isPlaying()) {
        await TrackSwitcher.create().switch(from, orchestrator);
      } else {
        await from.dispose();
        if (autoplay) await orchestrator.player.play();
      }
      this.active.value = next;
      this.#adopt(orchestrator, analyser, next);
      this.playing.value = orchestrator.player.isPlaying();
    } finally {
      this.switching.value = false;
    }
  }

  async #build(target: PCMSourceFile) {
    let analyser: AnalyserNode | null = null;
    const orchestrator = await CodecOrchestrator.create(
      target,
      this.codec.kind.value,
      (node) => {
        analyser = node.context.createAnalyser();
        analyser.fftSize = ANALYSER_FFT_SIZE;
        analyser.smoothingTimeConstant = ANALYSER_SMOOTHING;
        node.connect(analyser);
        return analyser;
      },
    );
    return { orchestrator, analyser: analyser as AnalyserNode | null };
  }

  #adopt(
    orchestrator: CodecOrchestrator,
    analyser: AnalyserNode | null,
    source: PCMSourceFile,
  ) {
    Analytics.track("file_loaded", {
      durationSeconds: orchestrator.pcmReader.info.durationInSeconds,
      sampleRate: orchestrator.sampleRate,
      channels: orchestrator.numChannels,
      bytes: source.originalSize,
    });
    this.#unsubscribeOrchestrator?.();
    this.#unsubscribeOrchestrator = orchestrator.sub((e) => {
      if (e.type === "playing") this.playing.value = true;
      if (e.type === "stopped" || e.type === "paused") {
        this.playing.value = false;
      }
    });
    this.codec.comparing.value = false;
    this.codec.resetFor(orchestrator);
    this.analyser.value = analyser;
    this.orchestrator.value = orchestrator;
  }

  #release() {
    this.#unsubscribeOrchestrator?.();
    this.#unsubscribeOrchestrator = null;
    this.orchestrator.value = null;
    this.analyser.value = null;
    this.playing.value = false;
    this.codec.comparing.value = false;
  }
}
