import { CodecOrchestrator } from "@/lib/codec-orchestrator";
import { Guesser, GuessResult } from "@/lib/guesser";
import { ReactiveValue } from "@/lib/reactive-value";
import { WavOptions } from "@/lib/wavcodec/types";
import { CodecControl } from "./codec-control";

const ESTIMATE_DEBOUNCE_MS = 200;

export class SizeEstimator {
  readonly #orchestrator: ReactiveValue<CodecOrchestrator | null>;
  readonly #codec: CodecControl;
  public readonly estimate = new ReactiveValue<GuessResult | null>(null);
  public readonly estimating = new ReactiveValue(false);
  public readonly estimateTick = new ReactiveValue(0);
  public readonly wavEstimate = new ReactiveValue<GuessResult | null>(null);

  #timer: ReturnType<typeof setTimeout> | undefined;
  #run = 0;

  public constructor(
    orchestrator: ReactiveValue<CodecOrchestrator | null>,
    codec: CodecControl,
  ) {
    this.#orchestrator = orchestrator;
    this.#codec = codec;
    orchestrator.subscribe(() => {
      this.estimate.value = null;
      this.#updateWavEstimate();
      this.#schedule();
    });
    codec.kind.subscribe(() => this.#schedule());
    codec.mp3.subscribe(() => this.#schedule());
    codec.opus.subscribe(() => this.#schedule());
    codec.flac.subscribe(() => this.#schedule());
    codec.wav.subscribe(() => this.#updateWavEstimate());
  }

  public cancelPending() {
    clearTimeout(this.#timer);
    this.#run++;
  }

  #updateWavEstimate() {
    const orchestrator = this.#orchestrator.value;
    if (!orchestrator) {
      this.wavEstimate.value = null;
      return;
    }
    const { info } = orchestrator.pcmReader;
    const sourceBytes =
      info.totalFrames * info.numberOfChannels * info.bytesPerSample;
    const estimatedOutputBytes = WavOptions.estimateBytes(
      this.#codec.wav.value,
      info.totalFrames,
    );
    this.wavEstimate.value = {
      ratio: estimatedOutputBytes / sourceBytes,
      estimatedOutputBytes,
    };
  }

  #schedule() {
    clearTimeout(this.#timer);
    const run = ++this.#run;
    const orchestrator = this.#orchestrator.value;
    const kind = this.#codec.kind.value;
    if (!orchestrator || kind === "wav") return;
    this.#timer = setTimeout(
      () => void this.#estimate(run, orchestrator, kind),
      ESTIMATE_DEBOUNCE_MS,
    );
  }

  async #estimate(
    run: number,
    orchestrator: CodecOrchestrator,
    kind: "mp3" | "opus" | "flac",
  ) {
    const cancelled = () => run !== this.#run;
    const reader = orchestrator.pcmReader;
    const guesser = new Guesser(
      reader.readPcmData.bind(reader),
      reader.info.sampleRate,
      reader.info.numberOfChannels,
      reader.info.bytesPerSample,
      reader.info.totalFrames,
    );
    this.estimating.value = true;
    try {
      const generator =
        kind === "mp3"
          ? await guesser.guessMp3(this.#codec.mp3.value)
          : kind === "opus"
            ? await guesser.guessOpus(this.#codec.opus.value)
            : await guesser.guessFlac(this.#codec.flac.value);
      let step = await generator.next();
      while (!step.done) {
        if (cancelled()) {
          await generator.return(undefined as never);
          return;
        }
        step = await generator.next();
      }
      if (cancelled()) return;
      this.estimate.value = step.value;
      this.estimateTick.value++;
    } finally {
      if (!cancelled()) this.estimating.value = false;
    }
  }
}
