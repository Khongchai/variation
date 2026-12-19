import { PCMSourceFile } from "@/lib/pcm-source-file";
import { AudioFileInfo } from "./type";

const FORMAT_IEEE_FLOAT = 3;
const FORMAT_EXTENSIBLE = 0xfffe;
const EXTENSIBLE_SUBFORMAT_OFFSET = 24;

/**
 * Interface representing some data in the header of a wave file
 */
export class WaveFileInfo implements AudioFileInfo {
  public static async fromSource(source: PCMSourceFile): Promise<WaveFileInfo> {
    return new WaveFileInfo(source.size, await source.readHeader());
  }

  private _interpreted: {
    fmtOffset: number;
    numberOfChannels: number;
    sampleRate: number;
    bitsPerSample: number;
    bytesPerSample: number;
    isFloat: boolean;
    byteRate: number;
    dataOffset: number; // The actual start of audio samples
    /**
     * Data size in bytes
     */
    dataSize: number;
    durationInSeconds: number;
  };

  public constructor(
    fileSize: number,
    private _raw: Uint8Array,
  ) {
    const view = new DataView(
      this._raw.buffer,
      this._raw.byteOffset,
      this._raw.byteLength,
    );

    if (this._readString(view, 8, 4) !== "WAVE") {
      throw new Error("RIFF file is not WAVE");
    }
    if (this._readString(view, 0, 4) !== "RIFF") {
      throw new Error("Not a valid RIFF file");
    }

    // 2. Find the "fmt " chunk to get audio properties
    const fmtOffset = this._findChunk(view, "fmt ");
    if (fmtOffset === -1) throw new Error("Could not find fmt chunk");

    // 3. Find the "data" chunk to determine where the header ends
    const dataOffset = this._findChunk(view, "data");
    if (dataOffset === -1) throw new Error("Could not find data chunk");

    const bitsPerSample = view.getUint16(fmtOffset + 14, true);
    const formatTag = view.getUint16(fmtOffset, true);
    const effectiveFormat =
      formatTag === FORMAT_EXTENSIBLE
        ? view.getUint16(fmtOffset + EXTENSIBLE_SUBFORMAT_OFFSET, true)
        : formatTag;

    // https://en.wikipedia.org/wiki/WAV
    //   [Master RIFF chunk]
    //    FileTypeBlocID  (4 bytes) : Identifier « RIFF »  (0x52, 0x49, 0x46, 0x46)
    //    FileSize        (4 bytes) : Overall file size minus 8 bytes
    //    FileFormatID    (4 bytes) : Format = « WAVE »  (0x57, 0x41, 0x56, 0x45)

    // [Chunk describing the data format]
    //    FormatBlocID    (4 bytes) : Identifier « fmt »  (0x66, 0x6D, 0x74, 0x20)
    //    BlocSize        (4 bytes) : Chunk size minus 8 bytes, which is 16 bytes here  (0x10)
    //    AudioFormat     (2 bytes) : Audio format (1: PCM integer, 3: IEEE 754 float)
    //    NbrChannels     (2 bytes) : Number of channels
    //    Frequency       (4 bytes) : Sample rate (in hertz)
    //    BytePerSec      (4 bytes) : Number of bytes to read per second (Frequency * BytePerBloc).
    //    BytePerBloc     (2 bytes) : Number of bytes per block (NbrChannels * BitsPerSample / 8).
    //    BitsPerSample   (2 bytes) : Number of bits per sample

    // [Chunk containing the sampled data]
    //    DataBlocID      (4 bytes) : Identifier « data »  (0x64, 0x61, 0x74, 0x61)
    //    DataSize        (4 bytes) : SampledData size
    //    SampledData

    const numChannels = view.getUint16(fmtOffset + 2, true);
    const bytesPerSample = bitsPerSample / 8;
    const effectiveDataSize = (() => {
      // the size specified in the header.
      const fileBytes = fileSize - dataOffset;
      const blockAlign = numChannels * bytesPerSample;
      // ey this is a snap to grid functino that snaps towards zero!
      return fileBytes - (fileBytes % blockAlign);
    })();

    const byteRate = view.getUint32(fmtOffset + 8, true);
    this._interpreted = {
      numberOfChannels: numChannels,
      sampleRate: view.getUint32(fmtOffset + 4, true),
      byteRate,
      bytesPerSample,
      bitsPerSample: bitsPerSample,
      isFloat: effectiveFormat === FORMAT_IEEE_FLOAT,
      dataSize: view.getUint32(dataOffset - 4, true),
      dataOffset: dataOffset,
      fmtOffset,
      durationInSeconds: effectiveDataSize / byteRate,
    };
  }

  /**
   * Scans the file for a specific chunk ID (e.g., 'fmt ', 'data')
   * returns the offset of the chunk's content.
   * 8 is usually the number of header followed by bytes
   */
  private _findChunk(view: DataView, id: string): number {
    let offset = 12; // Skip RIFF header (4), Size (4), and 'WAVE' (4)

    while (offset <= view.byteLength - 8) {
      const chunkId = this._readString(view, offset, 4);
      const chunkSize = view.getUint32(offset + 4, true);

      if (chunkId === id) {
        return offset + 8;
      }

      // Move to next chunk: Current offset + tag(4) + size(4) + the chunk's data
      // &1 to account for hidden pad bytes
      offset += 8 + chunkSize + (chunkSize & 1);
    }
    return -1;
  }

  private _readString(view: DataView, offset: number, length: number): string {
    let str = "";
    for (let i = 0; i < length; i++) {
      str += String.fromCharCode(view.getUint8(offset + i));
    }
    return str;
  }

  public get numberOfChannels(): number {
    return this._interpreted.numberOfChannels;
  }

  public get isFloat(): boolean {
    return this._interpreted.isFloat;
  }

  public get bytesPerSample(): number {
    return this._interpreted.bytesPerSample;
  }

  public get sampleRate(): number {
    return this._interpreted.sampleRate;
  }

  // aka header size
  public get dataOffset(): number {
    return this._interpreted.dataOffset;
  }

  public get pcmDataSize(): number {
    return this._interpreted.dataSize;
  }

  public get header(): Uint8Array {
    return this._raw.subarray(0, this._interpreted.dataOffset);
  }

  public get durationInSeconds() {
    return this._interpreted.durationInSeconds;
  }

  public get totalFrames(): number {
    const bytes = this._interpreted.dataSize;
    const out = Math.floor(
      bytes /
        this._interpreted.numberOfChannels /
        this._interpreted.bytesPerSample,
    );
    return out;
  }
}
