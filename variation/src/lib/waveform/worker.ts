import { PCMSourceFileMessage } from "@/lib/pcm-source-file/message";
import { PCMSourceFile } from "@/lib/pcm-source-file/source";
import { PeakBuilder } from "./peaks";
import { MainToWaveformWorker, WaveformWorkerToMain } from "./protocol.type";
import { WaveformRenderer } from "./renderer";
import { WaveFormat } from "./wave-format";

const SLICE_BYTES = 4 * 1024 * 1024;

class WaveformWorker {
  #renderer: WaveformRenderer | null = null;
  #source: PCMSourceFile | null = null;
  #format: WaveFormat | null = null;
  #requestedSamplesPerBin = 0;
  #samplesPerBin = 0;
  #generation = 0;

  public async handle(message: MainToWaveformWorker) {
    switch (message.type) {
      case "init": {
        this.#renderer = new WaveformRenderer(message.canvas, message.colors);
        this.#source = PCMSourceFileMessage.toPcmSourceFile(message.source);
        this.#requestedSamplesPerBin = message.samplesPerBin;
        try {
          this.#format = WaveFormat.parse(await this.#source.readHeader());
          await this.#analyse(message.fitWidth);
        } catch (e) {
          this.#send({ type: "error", message: (e as Error).message });
        }
        return;
      }
      case "fit": {
        if (!this.#format) return;
        const next = this.#fitSamplesPerBin(
          this.#requestedSamplesPerBin,
          this.#format.totalFrames,
          message.fitWidth,
        );
        if (next === this.#samplesPerBin) return;
        try {
          await this.#analyse(message.fitWidth);
        } catch (e) {
          this.#send({ type: "error", message: (e as Error).message });
        }
        return;
      }
      case "view": {
        this.#renderer?.setView(message.view);
        return;
      }
    }
  }

  async #analyse(fitWidth: number) {
    const source = this.#source;
    const format = this.#format;
    if (!source || !format) return;
    const generation = ++this.#generation;
    const firstPass = this.#samplesPerBin === 0;
    const samplesPerBin = this.#fitSamplesPerBin(
      this.#requestedSamplesPerBin,
      format.totalFrames,
      fitWidth,
    );
    const builder = new PeakBuilder(format, samplesPerBin);
    const end = Math.min(source.size, format.dataOffset + format.dataSize);
    // two analyse call can run concurrently.
    // this is ok since we are still saving allocation from n allocations per n iterations to 1 allocation per n iterations.
    let buffer = new Uint8Array(SLICE_BYTES);
    for (let offset = format.dataOffset; offset < end; offset += SLICE_BYTES) {
      const slice = await source.readInto(
        offset,
        buffer.subarray(0, Math.min(SLICE_BYTES, end - offset)),
      );
      buffer = new Uint8Array(slice.buffer);
      if (generation !== this.#generation) return;
      builder.push(slice);
      const ratio =
        (offset + slice.byteLength - format.dataOffset) /
        (end - format.dataOffset);
      if (firstPass) {
        this.#renderer?.setProgress(ratio);
        this.#send({ type: "progress", ratio });
      }
    }
    const peaks = builder.finish();
    this.#samplesPerBin = samplesPerBin;
    this.#renderer?.setPeaks(peaks);
    this.#send({
      type: "ready",
      info: {
        totalBins: peaks.binCount,
        samplesPerBin,
        sampleRate: peaks.sampleRate,
        durationSeconds: peaks.durationSeconds,
      },
    });
  }

  #fitSamplesPerBin(requested: number, totalFrames: number, fitWidth: number) {
    if (fitWidth <= 0 || totalFrames <= 0) return requested;
    const fillsWidth = Math.floor(totalFrames / fitWidth);
    return Math.max(1, Math.min(requested, fillsWidth));
  }

  #send(message: WaveformWorkerToMain) {
    postMessage(message);
  }
}

const worker = new WaveformWorker();
self.onmessage = (e: MessageEvent<MainToWaveformWorker>) => {
  void worker.handle(e.data);
};
