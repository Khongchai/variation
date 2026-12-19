import { PCMSourceFile } from "@/lib/pcm-source-file";
import { WaveFileInfo } from "../info/wave-file-info";
import { PcmStream } from "./type";

export class WaveReader extends PcmStream {
  #source: PCMSourceFile;
  #info: WaveFileInfo;
  #context: BaseAudioContext;
  public constructor(
    source: PCMSourceFile,
    info: WaveFileInfo,
    context: BaseAudioContext,
    maxRead: number,
  ) {
    super(maxRead);
    this.#source = source;
    this.#info = info;
    this.#context = context;
  }

  public get info() {
    return this.#info;
  }

  /**
   * When no data is read, returns null instead of empty array or an array containing only the header.
   * @see {WaveFileReader}
   */
  public async readPcmData(
    fromSample: number,
    toSample: number,
  ): Promise<Float32Array[] | null> {
    const actualFrom = fromSample * this.#info.numberOfChannels;
    const actualTo = toSample * this.#info.numberOfChannels;
    const rawDataAtPosition = await this.#readSamplesWithHeader(
      actualFrom,
      actualTo,
    );
    if (rawDataAtPosition == null) {
      return null;
    }

    const audioDataBefore = await this.#context.decodeAudioData(
      rawDataAtPosition.buffer,
    );

    const pcm: Float32Array[] = [];
    for (let i = 0; i < audioDataBefore.numberOfChannels; i++) {
      pcm.push(audioDataBefore.getChannelData(i));
    }
    return pcm;
  }

  /**
   * Returns null if no more samples.
   */
  async #readSamplesWithHeader(
    fromSample: number,
    toSample: number,
  ): Promise<Uint8Array<ArrayBuffer> | null> {
    const offset = this.#info.dataOffset;
    const byteRate = this.#info.bytesPerSample;
    const fromBytes = offset + fromSample * byteRate;
    const toBytes = Math.min(
      offset + toSample * byteRate,
      offset + this.#info.pcmDataSize,
    );
    const header = this.#info.header;
    if (toBytes <= fromBytes) {
      return null;
    }

    const withHeader = new Uint8Array(header.length + toBytes - fromBytes);
    withHeader.set(header);
    const read = await this.#source.readInto(
      fromBytes,
      withHeader.subarray(header.length),
    );
    // return null instead of zero because
    // it's weird for this method to return an array without the header.
    // however
    // if header is returned, then the callee will need to know too it should check
    // the returned array against header size.
    if (read.byteLength === 0) {
      return null;
    }

    const filled = new Uint8Array(
      read.buffer,
      // reset here because withHeader.subarray(header.length) above moves the offset.
      0,
      header.length + read.byteLength,
    );
    return filled;
  }
}
