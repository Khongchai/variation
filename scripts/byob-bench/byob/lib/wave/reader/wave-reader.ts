import { PCMSourceFile } from "@/lib/pcm-source-file";
import { WaveFileInfo } from "@/lib/wave/info/wave-file-info";
import { PcmStream } from "@/lib/wave/reader/type";
import { readBlobInto } from "../../byob-file-reader";

export class WaveReader extends PcmStream {
  public constructor(
    private _source: PCMSourceFile,
    private _info: WaveFileInfo,
    private _context: BaseAudioContext,
    maxRead: number,
  ) {
    super(maxRead);
  }

  public get info() {
    return this._info;
  }

  /**
   * When no data is read, returns null instead of empty array or an array containing only the header.
   * @see {WaveFileReader}
   */
  public async readPcmData(
    fromSample: number,
    toSample: number,
  ): Promise<Float32Array[] | null> {
    const actualFrom = fromSample * this._info.numberOfChannels;
    const actualTo = toSample * this._info.numberOfChannels;
    const rawDataAtPosition = await this._readSamplesWithHeader(
      actualFrom,
      actualTo,
    );
    if (rawDataAtPosition == null) {
      return null;
    }

    const audioDataBefore = await this._context.decodeAudioData(
      rawDataAtPosition.buffer,
    );

    const pcm: Float32Array[] = [];
    for (let i = 0; i < audioDataBefore.numberOfChannels; i++) {
      pcm.push(audioDataBefore.getChannelData(i));
    }
    return pcm;
  }

  private _byteRange(fromSample: number, toSample: number) {
    const offset = this._info.dataOffset;
    const byteRate = this._info.bytesPerSample;
    const fromBytes = offset + fromSample * byteRate;
    const toBytes = Math.min(
      offset + toSample * byteRate,
      offset + this._info.pcmDataSize,
      this._source.file.size,
    );
    return { fromBytes, toBytes: Math.max(fromBytes, toBytes) };
  }

  /**
   * Returns null if no more samples.
   */
  private async _readSamplesWithHeader(
    fromSample: number,
    toSample: number,
  ): Promise<Uint8Array<ArrayBuffer> | null> {
    const { fromBytes, toBytes } = this._byteRange(fromSample, toSample);
    // return null instead of zero because
    // it's weird for this method to return an array without the header.
    // however
    // if header is returned, then the callee will need to know too it should check
    // the returned array against header size.
    if (toBytes === fromBytes) {
      return null;
    }

    const headerBytes = this._info.header.length;
    const withHeader = new Uint8Array(toBytes - fromBytes + headerBytes);
    withHeader.set(this._info.header);
    const { buffer, filled } = await readBlobInto(
      this._source.file.slice(fromBytes, toBytes),
      withHeader.subarray(headerBytes),
    );
    return new Uint8Array(buffer, 0, headerBytes + filled);
  }
}
