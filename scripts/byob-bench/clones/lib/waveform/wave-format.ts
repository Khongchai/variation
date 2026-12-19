const IEEE_FLOAT = 3;
const EXTENSIBLE = 0xfffe;

export class WaveFormat {
  public static parse(bytes: Uint8Array): WaveFormat {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (
      WaveFormat._tag(view, 0) !== "RIFF" ||
      WaveFormat._tag(view, 8) !== "WAVE"
    ) {
      throw new Error("Not a RIFF/WAVE file");
    }
    const fmt = WaveFormat._findChunk(view, "fmt ");
    const data = WaveFormat._findChunk(view, "data");
    if (fmt < 0 || data < 0) throw new Error("Missing fmt or data chunk");

    let audioFormat = view.getUint16(fmt + 8, true);
    if (audioFormat === EXTENSIBLE) {
      audioFormat = view.getUint16(fmt + 8 + 24, true);
    }
    return new WaveFormat({
      isFloat: audioFormat === IEEE_FLOAT,
      channels: view.getUint16(fmt + 10, true),
      sampleRate: view.getUint32(fmt + 12, true),
      bitsPerSample: view.getUint16(fmt + 22, true),
      dataOffset: data + 8,
      dataSize: view.getUint32(data + 4, true),
    });
  }

  private static _tag(view: DataView, offset: number) {
    return String.fromCharCode(
      view.getUint8(offset),
      view.getUint8(offset + 1),
      view.getUint8(offset + 2),
      view.getUint8(offset + 3),
    );
  }

  private static _findChunk(view: DataView, id: string) {
    let offset = 12;
    while (offset + 8 <= view.byteLength) {
      if (WaveFormat._tag(view, offset) === id) return offset;
      const size = view.getUint32(offset + 4, true);
      offset += 8 + size + (size & 1);
    }
    return -1;
  }

  public readonly isFloat: boolean;
  public readonly channels: number;
  public readonly sampleRate: number;
  public readonly bitsPerSample: number;
  public readonly dataOffset: number;
  public readonly dataSize: number;

  private constructor(fields: {
    isFloat: boolean;
    channels: number;
    sampleRate: number;
    bitsPerSample: number;
    dataOffset: number;
    dataSize: number;
  }) {
    this.isFloat = fields.isFloat;
    this.channels = fields.channels;
    this.sampleRate = fields.sampleRate;
    this.bitsPerSample = fields.bitsPerSample;
    this.dataOffset = fields.dataOffset;
    this.dataSize = fields.dataSize;
    if (![8, 16, 24, 32, 64].includes(this.bitsPerSample)) {
      throw new Error(`Unsupported bit depth ${this.bitsPerSample}`);
    }
    if (this.isFloat && this.bitsPerSample < 32) {
      throw new Error("Float WAVE must be 32 or 64 bit");
    }
  }

  public get bytesPerSample() {
    return this.bitsPerSample / 8;
  }

  public get frameBytes() {
    return this.bytesPerSample * this.channels;
  }

  public get totalFrames() {
    return Math.floor(this.dataSize / this.frameBytes);
  }

  public get durationSeconds() {
    return this.totalFrames / this.sampleRate;
  }

  public readSample(view: DataView, byteOffset: number): number {
    if (this.isFloat) {
      return this.bitsPerSample === 32
        ? view.getFloat32(byteOffset, true)
        : view.getFloat64(byteOffset, true);
    }
    switch (this.bitsPerSample) {
      case 8:
        return (view.getUint8(byteOffset) - 128) / 128;
      case 16:
        return view.getInt16(byteOffset, true) / 32768;
      case 24: {
        const raw =
          view.getUint8(byteOffset) |
          (view.getUint8(byteOffset + 1) << 8) |
          (view.getInt8(byteOffset + 2) << 16);
        return raw / 8388608;
      }
      default:
        return view.getInt32(byteOffset, true) / 2147483648;
    }
  }
}
