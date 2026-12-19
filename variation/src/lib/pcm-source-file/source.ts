export abstract class PCMSourceFile {
  public static idOf(file: File): string {
    return `${file.name}/${file.size}/${file.lastModified}`;
  }

  public constructor(public file: File) {}

  public get name(): string {
    return this.file.name;
  }

  public get size(): number {
    return this.file.size;
  }

  public get originalSize(): number {
    return this.file.size;
  }

  public get id(): string {
    return PCMSourceFile.idOf(this.file);
  }

  abstract get formatLabel(): string;

  abstract readHeader(): Promise<Uint8Array>;

  abstract readInto(
    from: number,
    into: Uint8Array<ArrayBuffer>,
  ): Promise<Uint8Array<ArrayBuffer>>;
}
