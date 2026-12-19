import { wavHeader } from "@/lib/wavcodec/wav-header";
import {
  DecodedAudioKey,
  DecodedAudioStore,
  HEADER_INDEX,
} from "./store/decoded-audio-store";

export type DecodedLayout = {
  key: DecodedAudioKey;
  size: number;
  headerBytes: number;
  chunkBytes: number;
};

export class PcmChunkWriter {
  private _chunk: Float32Array;
  private _filledFrames = 0;
  private _index = 0;
  private _totalFrames = 0;

  public constructor(
    private readonly _store: DecodedAudioStore,
    private readonly _key: DecodedAudioKey,
    private readonly _chunkFrames: number,
    private readonly _numberOfChannels: number,
  ) {
    this._chunk = new Float32Array(_chunkFrames * _numberOfChannels);
  }

  public get totalFrames() {
    return this._totalFrames;
  }

  public async write(channels: Float32Array[]) {
    const frames = channels[0]?.length ?? 0;
    const channelCount = this._numberOfChannels;
    let at = 0;
    while (at < frames) {
      const take = Math.min(
        frames - at,
        this._chunkFrames - this._filledFrames,
      );
      for (let c = 0; c < channelCount; c++) {
        const source = channels[c];
        let out = this._filledFrames * channelCount + c;
        for (let i = at; i < at + take; i++) {
          this._chunk[out] = source[i];
          out += channelCount;
        }
      }
      at += take;
      this._filledFrames += take;
      this._totalFrames += take;
      if (this._filledFrames === this._chunkFrames) await this._flush();
    }
  }

  public async finish(sampleRate: number): Promise<DecodedLayout> {
    if (this._filledFrames > 0) await this._flush();
    const dataBytes =
      this._totalFrames *
      this._numberOfChannels *
      Float32Array.BYTES_PER_ELEMENT;
    const header = wavHeader(dataBytes, sampleRate, this._numberOfChannels, 32);
    await this._store.put(this._key, HEADER_INDEX, header);
    return {
      key: this._key,
      size: header.length + dataBytes,
      headerBytes: header.length,
      chunkBytes:
        this._chunkFrames *
        this._numberOfChannels *
        Float32Array.BYTES_PER_ELEMENT,
    };
  }

  private async _flush() {
    const used = this._filledFrames * this._numberOfChannels;
    const bytes = new Uint8Array(
      this._chunk.buffer.slice(0, used * Float32Array.BYTES_PER_ELEMENT),
    );
    this._filledFrames = 0;
    await this._store.put(this._key, this._index++, bytes);
  }
}
