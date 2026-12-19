import { SimpleEventBus } from "@/lib/simple-event-bus";
import { RealtimeAudioBuffer } from "../../circular-buffer/realtime-audio-buffer";
import { CHUNK_SIZE_IN_SAMPLES } from "../native-to-webview-audio/worker/config";
import { CodecWorkerBridgeBase } from "./codec-worker-base";

const PI_2 = Math.PI / 2;

function crossCorrelationZeroLag(arrayX: Float32Array, arrayY: Float32Array) {
  if (arrayX.length !== arrayY.length) {
    throw new Error("Arrays must be of the same length");
  }

  const N = arrayX.length;
  let dotProduct = 0;
  let sumSqX = 0;
  let sumSqY = 0;

  for (let i = 0; i < N; i++) {
    const x = arrayX[i];
    const y = arrayY[i];

    dotProduct += x * y;
    sumSqX += x * x;
    sumSqY += y * y;
  }

  const normalization = Math.sqrt(sumSqX * sumSqY);

  if (normalization === 0) return 0;

  return dotProduct / normalization;
}

export class BridgeBuffer {
  public constructor(
    public readonly codecBridge: CodecWorkerBridgeBase<unknown>,
    public readonly buffer: RealtimeAudioBuffer,
  ) {}

  public async dispose() {
    await this.codecBridge.dispose();
  }
}

export type BridgeBufferSwitcherEvent = {
  type: "codec-switched";
  /**
   * Name of codec's class like so: `MyClass.name`
   */
  toCodec: string;
};

export class CrossFadeBridgeBufferSwitcher {
  #count = 0;
  readonly #WARMUP_COUNT = 2;
  #bus = new SimpleEventBus<BridgeBufferSwitcherEvent>();
  public constructor(
    public current: BridgeBuffer,
    public next?: BridgeBuffer,
  ) {}

  public async dispose(): Promise<void> {
    await Promise.all([this.current.dispose(), this.next?.dispose()]);
  }

  public async discardNext() {
    await this.next?.dispose();
    this.#count = 0;
  }

  public readChunk(offset: number): Float32Array<ArrayBufferLike>[] {
    if (this.next) {
      this.#count++;
    }

    const warmedUpEnough = this.#count > this.#WARMUP_COUNT;
    if (warmedUpEnough && this.next) {
      const [currentChunk, nextChunk] = [this.current, this.next].map((x) =>
        x.buffer.readChunk(offset, offset + CHUNK_SIZE_IN_SAMPLES),
      );

      const channelCorrelations = currentChunk.map((_, i) => {
        return crossCorrelationZeroLag(currentChunk[i], nextChunk[i]);
      });

      // cross fade
      for (let chan = 0; chan < currentChunk.length; chan++) {
        const from = currentChunk[chan];
        const to = nextChunk[chan];
        if (from.length !== to.length) {
          throw new Error(
            "Invalid state, from and to pcm buffers length should match",
          );
        }
        let corr = channelCorrelations[chan];
        corr = Math.min(1, Math.max(corr, -1));
        if (corr == null) {
          throw new Error("Correlation not defined");
        }

        // either perform linear or power cross fade based on correlation to avoid
        // dips/spikes in audio
        if (corr <= 0) {
          for (let i = 0; i < from.length; i++) {
            const k = i / from.length;
            to[i] = Math.cos(k * PI_2) * from[i] + Math.sin(k * PI_2) * to[i];
          }
        } else {
          // corr here is guaranteed to be > 0
          // adaptive cross fade -- either power fade or lienar fade based on k
          for (let i = 0; i < from.length; i++) {
            const k = i / from.length;
            const gain1Linear = 1 - k;
            const gain2Linear = k;
            const gain1Power = Math.cos(PI_2 * k);
            const gain2Power = Math.sin(PI_2 * k);
            const gain1 = (1 - corr) * gain1Power + corr * gain1Linear;
            const gain2 = (1 - corr) * gain2Power + corr * gain2Linear;
            to[i] = gain1 * from[i] + gain2 * to[i];
          }
        }
      }

      const previous = this.current;
      void previous.dispose(); // reminder -- this disposes the worker thread.
      this.current = this.next;
      this.#count = 0;
      this.next = undefined;
      this.#bus.pub({
        type: "codec-switched",
        toCodec: this.current.codecBridge.constructor.name,
      });

      return nextChunk;
    }

    // decode both to warm up `next` too if `next` exists.
    const [read] = [this.current, ...(this.next ? [this.next] : [])].map((x) =>
      x.buffer.readChunk(offset, offset + CHUNK_SIZE_IN_SAMPLES),
    );

    return read;
  }

  public sub(l: (e: BridgeBufferSwitcherEvent) => void): () => void {
    return this.#bus.sub(l);
  }
}
