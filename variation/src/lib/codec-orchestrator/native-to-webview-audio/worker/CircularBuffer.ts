import { READ_WRITE_POINTER_DISTANCE } from "./config";

type Buffer = Channel[];
type Channel = Bucket[];
type Bucket = Float32Array;

/**
 * A single-input circular buffer.
 *
 * Create as many instances of this class as the number of inputs you have.
 *
 * This buffer helps manage the write pointer. I'm using the audio thread's currentFrame as the write pointer, hence
 * its absence from this class.
 *
 * This circular buffer can be visualized like this
 *
 * ```
 * _buffer = [
 *     [  // channel 1
 *        // ...
 *     ],
 *      [ // channel 2
 *          [ // bucket1
 *              ...hop
 *          ],
 *          bucket2,
 *          bucket3,
 *          bucket4
 *      ]
 * ]
 * ```
 *
 * A buffer holds a number of channels. Each channel holds a number of buckets. Each bucket represents a `hop` of `Float32Array` data.
 */
export class CircularBuffer {
  readonly #buffers: Buffer;

  #bucketWritePointer = -1;

  readonly #channelCount: number;
  /**
   * This is usually 128, the audio worklet size.
   */
  readonly #hopSize: number;
  /**
   * The number of buckets in the buffer.
   */
  readonly #bucketsCount: number;
  readonly #chunkSize: number;

  public constructor({
    chunkSize,
    circularBufferSizeInChunks,
    channelCount,
    hopSize,
  }: {
    /**
     * The size of chunks in hops
     */
    chunkSize: number;
    /**
     * How many chunks of `chunkSize` to store in the circular buffer.
     */
    circularBufferSizeInChunks: number;
    channelCount: number;
    hopSize: number;
  }) {
    this.#chunkSize = chunkSize;
    this.#hopSize = hopSize;
    this.#channelCount = channelCount;

    this.#bucketsCount = this.#chunkSize * circularBufferSizeInChunks;
    const buildBucket = () => {
      return Array.from(
        { length: this.#bucketsCount },
        () => new Float32Array(this.#hopSize),
      );
    };
    this.#buffers = Array.from(
      { length: channelCount },
      buildBucket.bind(this),
    );
  }

  /**
   * true means circular pointer will wrap if hop is passed in.
   */
  public readMoreThanWrite(hop: number) {
    return hop >= this.#bucketWritePointer;
  }

  /**
   * When we read from this buffer, we convert the current hop to a bucket position and read from all channels at that position.
   */
  public peek(hopTo: number): Float32Array[] {
    const readPos = Math.floor(hopTo % this.#bucketsCount);
    return this.#buffers.map((b) => b[readPos]);
  }

  /**
   * Receive data adds the data to the buffer in a circular fashion.
   *
   * The write pointer is forwarded by the appropriate number of buckets.
   */
  public receive(data: Float32Array[]) {
    if (data.length != this.#channelCount) {
      console.error("Channel length mismatch, cannot receive.");
      return;
    }

    const correctChunkSize = data[0].length / this.#hopSize === this.#chunkSize;
    if (!correctChunkSize) {
      console.error(
        `Chunk size mismatch, cannot receive. Want ${this.#chunkSize}, got ${data[0].length / this.#hopSize}`,
      );
      return;
    }

    let currentBucket = this.#bucketWritePointer;
    let channel = 0;
    for (let j = 0; j < this.#chunkSize; j++) {
      const wrapped = ++currentBucket % this.#bucketsCount;
      for (channel = 0; channel < this.#channelCount; channel++) {
        this.#buffers[channel][wrapped].set(
          data[channel].subarray(j * this.#hopSize, (j + 1) * this.#hopSize),
        );
      }
    }

    this.#bucketWritePointer = currentBucket;
  }

  public readAboutToOvertakeWrite(currentHop: number) {
    const yes =
      this.#bucketWritePointer - currentHop < READ_WRITE_POINTER_DISTANCE;
    return yes;
  }

  /**
   * Allows the write pointer to be set to a specific hop position.
   */
  public setWritePointer(hopPosition: number) {
    // We must first find out in which `chunk` the hop is, then set the write pointer to the start of that chunk.
    // Without this step, the write pointer will be set to the hop position instead and when you seek,
    // the audio will be written to the wrong bucket. This will cause a certain set of audio region to output
    // the same audio data, corresponding to the size of your chunk.
    const correctBucket =
      Math.floor(hopPosition / this.#chunkSize) * this.#chunkSize;
    this.#bucketWritePointer = correctBucket;
  }

  public fillBuffers(value: number) {
    this.#buffers.forEach((channels) => {
      channels.forEach((c) => {
        c.fill(value);
      });
    });
  }

  public clear() {
    this.#bucketWritePointer = 0;
  }
}
