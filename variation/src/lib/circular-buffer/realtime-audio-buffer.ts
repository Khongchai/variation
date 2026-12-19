import { circularSegments } from "@/lib/circular-buffer/circular-segment";
import { SimpleEventBus } from "../simple-event-bus";

export type AudioBufferEvent =
  | { type: "receive" }
  | { type: "buffer-filled" }
  | { type: "read" };
/**
 * Forward-only 3-pointer audio buffer.
 *
 * Audio buffer tuned only for real time playing (read overtake write => end)
 */
export class RealtimeAudioBuffer {
  #bufferSize: number;
  #channelCount: number;
  #minDistance: number;
  #requestNext: (
    fromSample: number,
    toSample: number,
  ) => Promise<Float32Array<ArrayBufferLike>[] | null>;
  /**
   * One buffer per channel
   */
  #circularBuffers: Float32Array[];
  #readOffset = 0;
  #writeOffset = 0;
  #requestOffset = 0;
  #requesting = false;
  #ended = false;
  #bus = new SimpleEventBus<AudioBufferEvent>();
  public constructor(
    /**
     * Per-channel buffer size
     */
    bufferSize: number,
    channelCount: number,
    minDistance: number,
    requestNext: (
      fromSample: number,
      toSample: number,
    ) => Promise<Float32Array<ArrayBufferLike>[] | null>,
  ) {
    this.#bufferSize = bufferSize;
    this.#channelCount = channelCount;
    this.#minDistance = minDistance;
    this.#requestNext = requestNext;
    if (this.#channelCount === 0) {
      throw new Error("Channel count can't be 0");
    }
    if (this.#minDistance >= this.#bufferSize) {
      throw new Error(
        "Min distance can't be larger or equal to than sizeInFloat32ArraySample",
      );
    }
    this.#circularBuffers = Array.from(
      { length: this.#channelCount },
      () => new Float32Array(this.#bufferSize),
    );
  }

  public get readOffset() {
    return this.#readOffset;
  }

  public get positions(): readonly [
    read: number,
    write: number,
    request: number,
  ] {
    return [this.#readOffset, this.#writeOffset, this.#requestOffset];
  }

  /**
   * Forwards read offset.
   */
  public readChunk(
    // inclusive
    from: number,
    // exclusive
    to: number,
  ): Float32Array[] {
    const readSize = to - from;

    // see adr 0002
    if (from > this.#writeOffset || to > this.#writeOffset) {
      return Array.from(
        { length: this.#channelCount },
        () => new Float32Array(readSize),
      );
    }

    if (readSize > this.#bufferSize) {
      throw new Error(
        "Reading more than buffer size. What are you trying to do?",
      );
    }
    try {
      const res: Float32Array[] = Array.from(
        { length: this.#channelCount },
        () => new Float32Array(readSize),
      );
      for (const seg of circularSegments(from, readSize, this.#bufferSize)) {
        for (let i = 0; i < this.#channelCount; i++) {
          const source = this.#circularBuffers[i].subarray(
            seg.bufferOffset,
            seg.bufferOffset + seg.length,
          );
          res[i].set(source, seg.dataOffset);
        }
      }
      return res;
    } finally {
      this.#readOffset = to;
      void this.maybeRequestNext();
      this.#bus.pub({ type: "read" });
    }
  }

  #receiveChunk(data: Float32Array[]): void {
    // if this was reset and the chunk comes after, the chunk is no longer valid.

    if (data.length !== this.#circularBuffers.length) {
      throw new Error("Channel size mismatch");
    }
    if (data.length > this.#bufferSize) {
      throw new Error("Chunk size too large");
    }

    const writeSize = data[0].length;
    for (const seg of circularSegments(
      this.#writeOffset,
      writeSize,
      this.#bufferSize,
    )) {
      for (let i = 0; i < this.#channelCount; i++) {
        const source = data[i].subarray(
          seg.dataOffset,
          seg.dataOffset + seg.length,
        );
        this.#circularBuffers[i].set(source, seg.bufferOffset);
      }
    }

    this.#bus.pub({ type: "receive" });
  }

  public async maybeRequestNext() {
    if (this.#ended) return;
    if (this.#requesting) {
      return;
    }

    const dist = this.#writeOffset - this.#readOffset;
    if (dist < this.#minDistance) {
      this.#requesting = true;
      let result: Float32Array[] | null = null;
      try {
        result = await this.#requestNext(
          this.#requestOffset,
          this.#requestOffset + this.#minDistance,
        );
      } finally {
        this.#requesting = false;
      }

      // a little weird that `maybeRequestNext` is responsible for ending the buffer.
      if (!result || result.length === 0) {
        this.#ended = true;
        this.#bus.pub({ type: "buffer-filled" });
        return;
      }

      this.#receiveChunk(result);
      this.#forwardPostRequestOffset(result);

      void this.maybeRequestNext();
    } else {
      this.#bus.pub({ type: "buffer-filled" });
    }
  }

  #forwardPostRequestOffset(result: Float32Array[]) {
    if (result.length === 0) {
      throw new Error("Result size can't be zero");
    }
    this.#writeOffset += result[0].length;
    this.#requestOffset += this.#minDistance;
  }

  public reset(sampleOffset = 0) {
    this.#readOffset = sampleOffset;
    this.#writeOffset = sampleOffset;
    this.#requestOffset = sampleOffset;
    this.#requesting = false;
    this.#ended = false;
    this.#circularBuffers.forEach((c) => c.fill(0));
  }

  public sub(l: (e: AudioBufferEvent) => void) {
    return this.#bus.sub(l);
  }

  public waitFor(predicate: (e: AudioBufferEvent) => boolean) {
    return this.#bus.waitFor(predicate);
  }
}
