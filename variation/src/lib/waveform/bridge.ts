import { PCMSourceFileMessage } from "@/lib/pcm-source-file/message";
import { PCMSourceFile } from "@/lib/pcm-source-file/source";
import { Dispose, SimpleEventBus } from "@/lib/simple-event-bus";
import {
  WaveformColors,
  WaveformView,
  WaveformWorkerToMain,
} from "./protocol.type";
const url = new URL("./worker.ts", import.meta.url);
export class WaveformWorkerBridge {
  readonly #worker: Worker;
  public static create(
    canvas: HTMLCanvasElement,
    source: PCMSourceFile,
    samplesPerBin: number,
    fitWidth: number,
    colors: WaveformColors,
  ): WaveformWorkerBridge {
    const worker = new Worker(url);
    const offscreen = canvas.transferControlToOffscreen();
    worker.postMessage(
      {
        type: "init",
        canvas: offscreen,
        source: PCMSourceFileMessage.fromPcmSourceFile(source),
        samplesPerBin,
        fitWidth,
        colors,
      },
      [offscreen],
    );
    return new WaveformWorkerBridge(worker);
  }

  readonly #bus = new SimpleEventBus<WaveformWorkerToMain>();

  private constructor(worker: Worker) {
    this.#worker = worker;
    this.#worker.onmessage = (e: MessageEvent<WaveformWorkerToMain>) => {
      this.#bus.pub(e.data);
    };
  }

  public setView(view: WaveformView) {
    this.#worker.postMessage({ type: "view", view });
  }

  public fit(fitWidth: number) {
    this.#worker.postMessage({ type: "fit", fitWidth });
  }

  public sub(listener: (e: WaveformWorkerToMain) => void): Dispose {
    return this.#bus.sub(listener);
  }

  public dispose() {
    this.#worker.onmessage = null;
    this.#worker.terminate();
  }
}
