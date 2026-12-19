import { Analytics } from "@/lib/analytics";
import { CodecOrchestrator } from "@/lib/codec-orchestrator";
import { CodecWorkerBridgeBase } from "@/lib/codec-orchestrator/audio-codec-pipeline/codec-worker-base";
import { FlacCodecWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/flacCodecWorker/bridge";
import { Mp3CodecWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/mp3CodecWorker/bridge";
import { OpusCodecWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/opusCodecWorker/bridge";
import { PassthroughWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/passthroughWorker";
import { WavCodecWorkerBridge } from "@/lib/codec-orchestrator/audio-codec-pipeline/wavCodecWorker/bridge";
import { ExportCodec } from "@/lib/exporter";
import { FlacOptions } from "@/lib/flaccodec/options";
import { LameOptions } from "@/lib/mp3codec/encoder";
import { OpusOptions } from "@/lib/opuscodec/types";
import { Queue } from "@/lib/queue";
import { ReactiveValue } from "@/lib/reactive-value";
import { WavOptions } from "@/lib/wavcodec/types";
import { CODEC_MODES, CodecKind, OPUS_BANDWIDTH_HZ } from "./codec-presets";

const DEFAULT_SAMPLE_RATE = 44_100;
const DEFAULT_CHANNELS = 2;

export class CodecControl {
  readonly #orchestrator: ReactiveValue<CodecOrchestrator | null>;
  public static labelOf(kind: CodecKind): string {
    return (
      CODEC_MODES.find((c) => c.value === kind)?.label ?? kind.toUpperCase()
    );
  }

  public static cutoffHzOf(
    kind: CodecKind,
    mp3: LameOptions,
    opus: OpusOptions,
    wav: WavOptions,
    flac: FlacOptions,
  ): number | null {
    if (kind === "mp3") return mp3.lowpassFreq > 0 ? mp3.lowpassFreq : null;
    if (kind === "opus") return OPUS_BANDWIDTH_HZ[opus.maxBandwidth];
    const pcm = kind === "flac" ? flac : wav;
    if (pcm.targetSampleRate < pcm.sampleRate) return pcm.targetSampleRate / 2;
    return null;
  }

  public static exportCodecOf(
    kind: CodecKind,
    mp3: LameOptions,
    opus: OpusOptions,
    wav: WavOptions,
    flac: FlacOptions,
    sampleRate: number,
  ): ExportCodec {
    switch (kind) {
      case "mp3":
        return { type: "mp3", options: mp3 };
      case "opus":
        return { type: "opus", options: { ...opus, sampleRate } };
      case "wav":
        return { type: "wav", options: wav };
      case "flac":
        return { type: "flac", options: flac };
    }
  }

  public readonly kind = new ReactiveValue<CodecKind>("mp3");
  public readonly mp3 = new ReactiveValue<LameOptions>(
    LameOptions.ok(DEFAULT_SAMPLE_RATE, DEFAULT_CHANNELS),
  );
  public readonly opus = new ReactiveValue<OpusOptions>(
    OpusOptions.ok(DEFAULT_SAMPLE_RATE, DEFAULT_CHANNELS),
  );
  public readonly wav = new ReactiveValue<WavOptions>(
    WavOptions.ok(DEFAULT_SAMPLE_RATE, DEFAULT_CHANNELS),
  );
  public readonly flac = new ReactiveValue<FlacOptions>(
    FlacOptions.ok(DEFAULT_SAMPLE_RATE, DEFAULT_CHANNELS),
  );
  public readonly applying = new ReactiveValue(false);
  public readonly appliedTick = new ReactiveValue(0);
  public readonly comparing = new ReactiveValue(false);

  #pendingSwaps = 0;
  readonly #compareQueue = new Queue();

  public constructor(orchestrator: ReactiveValue<CodecOrchestrator | null>) {
    this.#orchestrator = orchestrator;
  }

  public resetFor(orchestrator: CodecOrchestrator) {
    const { sampleRate, numChannels } = orchestrator;
    this.mp3.value = LameOptions.ok(sampleRate, numChannels);
    this.opus.value = OpusOptions.ok(sampleRate, numChannels);
    this.wav.value = WavOptions.ok(
      sampleRate,
      numChannels,
      orchestrator.pcmReader.info.bytesPerSample,
    );
    this.flac.value = FlacOptions.ok(
      sampleRate,
      numChannels,
      orchestrator.pcmReader.info.bytesPerSample,
    );
  }

  public readonly switchTo = (kind: CodecKind) => {
    Analytics.track("codec_switched", { codec: kind });
    this.kind.value = kind;
    if (!this.#orchestrator.value) return;
    void this.#swap(() => this.#bridgeFor(kind));
  };

  public readonly applyMp3 = (next: LameOptions) => {
    Analytics.settingsChanged("mp3", this.mp3.value, next);
    this.mp3.value = next;
    void this.#swap(() => Mp3CodecWorkerBridge.create(next));
  };

  public readonly applyOpus = (next: OpusOptions) => {
    Analytics.settingsChanged("opus", this.opus.value, next);
    this.opus.value = next;
    void this.#swap(() => OpusCodecWorkerBridge.create(next));
  };

  public readonly applyWav = (next: WavOptions) => {
    Analytics.settingsChanged("wav", this.wav.value, next);
    this.wav.value = next;
    void this.#swap(() => WavCodecWorkerBridge.create(next));
  };

  public readonly applyFlac = (next: FlacOptions) => {
    Analytics.settingsChanged("flac", this.flac.value, next);
    const previous = this.flac.value;
    this.flac.value = next;
    if (
      JSON.stringify(FlacOptions.toWavOptions(previous)) ===
      JSON.stringify(FlacOptions.toWavOptions(next))
    ) {
      return;
    }
    void this.#swap(() => FlacCodecWorkerBridge.create(next));
  };

  public readonly compareStart = () => {
    const orchestrator = this.#orchestrator.value;
    if (!orchestrator || this.applying.value) return;
    Analytics.track("compare_held", { codec: this.kind.value });
    this.comparing.value = true;
    void this.#compareQueue.add("original", async () => {
      await orchestrator.codec.changeCodec(
        PassthroughWorkerBridge.create(orchestrator.sampleRate),
      );
    });
  };

  public readonly compareEnd = () => {
    const orchestrator = this.#orchestrator.value;
    if (!orchestrator) return;
    this.comparing.value = false;
    const kind = this.kind.value;
    void this.#compareQueue.add("encoded", async () => {
      await orchestrator.codec.changeCodec(await this.#bridgeFor(kind));
    });
  };

  public exportTemplate(): ExportCodec {
    const orchestrator = this.#orchestrator.value;
    if (!orchestrator) throw new Error("No file loaded");
    if (this.kind.value === "wav") {
      return { type: "wav", options: this.wav.value };
    }
    if (this.kind.value === "flac") {
      return { type: "flac", options: this.flac.value };
    }
    const bridge = orchestrator.codec.getCurrentCodecBridge();
    if (bridge instanceof Mp3CodecWorkerBridge) {
      return { type: "mp3", options: bridge.currentSettings() };
    }
    if (bridge instanceof OpusCodecWorkerBridge) {
      return {
        type: "opus",
        options: {
          ...bridge.currentSettings(),
          sampleRate: orchestrator.sampleRate,
        },
      };
    }
    throw new Error("Unrecognized codec");
  }

  #bridgeFor(kind: CodecKind): Promise<CodecWorkerBridgeBase<unknown>> {
    switch (kind) {
      case "mp3":
        return Mp3CodecWorkerBridge.create(this.mp3.value);
      case "opus":
        return OpusCodecWorkerBridge.create(this.opus.value);
      case "wav":
        return WavCodecWorkerBridge.create(this.wav.value);
      case "flac":
        return FlacCodecWorkerBridge.create(this.flac.value);
    }
  }

  async #swap(make: () => Promise<CodecWorkerBridgeBase<unknown>>) {
    const orchestrator = this.#orchestrator.value;
    if (!orchestrator) return;
    this.#pendingSwaps++;
    this.applying.value = true;
    try {
      await orchestrator.codec.changeCodec(await make());
      this.appliedTick.value++;
    } finally {
      this.#pendingSwaps--;
      this.applying.value = this.#pendingSwaps > 0;
    }
  }
}
