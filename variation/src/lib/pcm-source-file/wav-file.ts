import { PCMSourceFile } from "./source";

export class WavSourceFile extends PCMSourceFile {
  public constructor(file: File) {
    super(file);
  }

  public get formatLabel(): string {
    return "WAV";
  }

  public async readHeader(): Promise<Uint8Array> {
    // header interpretation
    // all wav headers SHOULD be smaller than this.
    const testChunkBytes = 10_000;
    const startingChunks = this.file.slice(0, testChunkBytes);
    const buf = await startingChunks.arrayBuffer();
    const wrapped = new Uint8Array(buf);
    if (wrapped.length <= 44) {
      throw new Error("File length too short");
    }
    return wrapped;
  }

  public async readInto(
    from: number,
    into: Uint8Array<ArrayBuffer>,
  ): Promise<Uint8Array<ArrayBuffer>> {
    const capacity = into.byteLength;
    const blob = this.file.slice(from, from + capacity);
    const stream = blob.stream();
    const reader: ReadableStreamBYOBReader = stream.getReader({ mode: "byob" });
    let target = into;
    let filled = 0;
    // We need multiple reads because (from MDN):
    // >> If the stream queues are empty, the request may be supplied as a zero-copy transfer from the underlying byte source.
    while (filled < capacity) {
      const { value, done } = await reader.read(target.subarray(filled));
      if (!value) break;
      target = new Uint8Array(
        value.buffer,
        value.byteOffset - filled,
        capacity,
      );
      filled += value.byteLength;
      if (done) break;
    }
    reader.releaseLock();
    return target.subarray(0, filled);
  }
}
