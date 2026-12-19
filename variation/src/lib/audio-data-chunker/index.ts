import { InvalidChannelCount } from "../error";

export class AudioDataChunker {
  #channelCount: number;
  #bufferSize: number;
  // each member of the channel buffer array is of "frameSize" size.
  // in each encoding loop, left over float32s are stored in the array.
  #channelBuffers: Float32Array[];
  #channelBufferWritePointer: number = 0;
  public constructor(channelCount: number, bufferSize: number) {
    this.#channelCount = channelCount;
    this.#bufferSize = bufferSize;
    this.#channelBuffers = Array.from(
      { length: this.#channelCount },
      () => new Float32Array(this.#bufferSize),
    );
  }

  public reset() {
    this.#channelBuffers = Array.from(
      { length: this.#channelCount },
      () => new Float32Array(this.#bufferSize),
    );
    this.#channelBufferWritePointer = 0;
  }

  public *chunk(data: Float32Array[]): Generator<Float32Array<ArrayBuffer>[]> {
    const channelCount = data.length;
    if (channelCount === 0) return [];
    if (channelCount !== this.#channelCount) {
      throw new InvalidChannelCount();
    }

    const totalLength = data[0].length + this.#channelBufferWritePointer;
    const remaining = totalLength % this.#bufferSize;
    const valid = totalLength - remaining;

    if (valid === 0) {
      // very last chunk
      for (let channel = 0; channel < channelCount; channel++) {
        this.#channelBuffers[channel].set(
          data[channel],
          this.#channelBufferWritePointer,
        );
      }
      this.#channelBufferWritePointer = remaining;
      return [];
    }

    // TODO: instead of contiuous array here, we can optimize by chunking here
    // immediately to avoid allocations later.
    const staging = Array.from(
      { length: channelCount },
      () => new Float32Array(valid),
    );
    for (let channel = 0; channel < data.length; channel++) {
      // grab leftover data from previous process, if any
      if (this.#channelBufferWritePointer > 0) {
        staging[channel].set(
          this.#channelBuffers[channel].subarray(
            0,
            this.#channelBufferWritePointer,
          ),
        );
      }

      staging[channel].set(
        data[channel].subarray(0, valid - this.#channelBufferWritePointer),
        this.#channelBufferWritePointer,
      );
      // if this perfectly aligns, this._channelBuffers will contain garbage data,
      //
      // which is ok. Whether the garbage is read or not is safely guarded by _channelBufferWritePointer.
      this.#channelBuffers[channel].set(
        data[channel].subarray(valid - this.#channelBufferWritePointer),
      );
    }
    this.#channelBufferWritePointer = remaining;

    const framesCount = staging[0].length / this.#bufferSize;
    for (let i = 0; i < framesCount; i++) {
      const inputs = staging.map(() => new Float32Array(this.#bufferSize));
      inputs.forEach((input, index) => {
        input.set(
          staging[index].subarray(
            i * this.#bufferSize,
            (i + 1) * this.#bufferSize,
          ),
        );
      });
      yield inputs;
    }
  }

  public inspectLeftOver(): number {
    return this.#channelBufferWritePointer;
  }
}
