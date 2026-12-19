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

  public slice(from: number, to: number): Promise<ArrayBuffer> {
    const buf = this.file.slice(from, to).arrayBuffer();
    return buf;
  }
}
