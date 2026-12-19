export type ByobFill = "loop" | "min";

export class ByobFileReader {
  public static defaultFill: ByobFill = "loop";

  private readonly _reader: ReadableStreamBYOBReader;
  private _scratch: ArrayBuffer;
  private _done = false;
  private _reads = 0;

  public constructor(
    blob: Blob,
    scratchBytes: number,
    private readonly _fill: ByobFill = ByobFileReader.defaultFill,
  ) {
    this._reader = blob.stream().getReader({ mode: "byob" });
    this._scratch = new ArrayBuffer(scratchBytes);
  }

  public get underlyingReads() {
    return this._reads;
  }

  public async read(): Promise<Uint8Array<ArrayBuffer> | null> {
    const filled = await this._fillScratch();
    return filled === 0 ? null : new Uint8Array(this._scratch, 0, filled);
  }

  public cancel() {
    return this._reader.cancel();
  }

  private async _fillScratch() {
    let buffer = this._scratch;
    let filled = 0;
    while (!this._done && filled < buffer.byteLength) {
      const view = new Uint8Array(buffer, filled);
      const { value, done } =
        this._fill === "min"
          ? await this._reader.read(view, { min: view.byteLength })
          : await this._reader.read(view);
      this._reads++;
      if (value) {
        buffer = value.buffer;
        filled += value.byteLength;
      }
      if (done) this._done = true;
    }
    this._scratch = buffer;
    return filled;
  }
}

export async function readBlobInto(
  blob: Blob,
  target: Uint8Array<ArrayBuffer>,
): Promise<{ buffer: ArrayBuffer; filled: number }> {
  const reader = blob.stream().getReader({ mode: "byob" });
  const start = target.byteOffset;
  const capacity = target.byteLength;
  let buffer = target.buffer;
  let filled = 0;
  try {
    while (filled < capacity) {
      const { value, done } = await reader.read(
        new Uint8Array(buffer, start + filled, capacity - filled),
      );
      if (value) {
        buffer = value.buffer;
        filled += value.byteLength;
      }
      if (done) break;
    }
  } finally {
    reader.releaseLock();
  }
  return { buffer, filled };
}
