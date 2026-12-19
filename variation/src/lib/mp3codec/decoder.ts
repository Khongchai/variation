import { MPEGDecodedAudio, MPEGDecoder } from "mpg123-decoder";

export class Mp3Decoder {
  #decoder: MPEGDecoder;
  public static async create(): Promise<Mp3Decoder> {
    const decoder = new MPEGDecoder();
    await decoder.ready;
    return new Mp3Decoder(decoder);
  }

  private constructor(decoder: MPEGDecoder) {
    this.#decoder = decoder;
  }

  public decode(mp3Data: Uint8Array): MPEGDecodedAudio {
    if (mp3Data.length === 0) {
      return {
        channelData: [],
        errors: [],
        // If someone reads this some shit is going to happen, better to return just Float32Array[]
        sampleRate: 0,
        samplesDecoded: 0,
      };
    }
    const res = this.#decoder.decode(mp3Data);
    return res;
  }

  public async reset() {
    await this.#decoder.reset();
  }

  public free() {
    this.#decoder.free();
  }
}
