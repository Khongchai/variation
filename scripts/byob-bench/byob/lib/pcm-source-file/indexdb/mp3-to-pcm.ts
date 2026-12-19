import { MPEGDecoder } from "mpg123-decoder";
import { DecodedLayout, PcmChunkWriter } from "@/lib/pcm-source-file/indexdb/pcm-chunk-writer";
import { ByobFileReader } from "../../byob-file-reader";

const READ_BYTES = 1024 * 1024;
const ID3_HEADER_BYTES = 10;
const ID3_FOOTER_FLAG = 0x10;
const FRAME_SCAN_BYTES = 64 * 1024;
const MPEG_VERSION_RESERVED = 1;
const LAYER_RESERVED = 0;
const BITRATE_INDEX_FREE = 0;
const BITRATE_INDEX_BAD = 15;
const SAMPLE_RATE_INDEX_RESERVED = 3;
const CHANNEL_MODE_MONO = 3;

export class Mp3ToPcm {
  public static async convert(
    file: File,
    createWriter: (numberOfChannels: number) => PcmChunkWriter,
    onProgress?: (ratio: number) => void,
  ): Promise<DecodedLayout> {
    const channels = await Mp3ToPcm._channelsOf(file);
    let writer: PcmChunkWriter | null = null;
    const decoder = new MPEGDecoder();
    await decoder.ready;
    let sampleRate = 0;
    const reader = new ByobFileReader(file, READ_BYTES);
    let at = 0;
    try {
      for (let chunk = await reader.read(); chunk; chunk = await reader.read()) {
        const out = decoder.decode(chunk);
        at += chunk.length;
        onProgress?.(at / file.size);
        if (out.samplesDecoded === 0) continue;
        sampleRate = out.sampleRate;
        if (!writer) {
          writer = createWriter(channels);
        }
        await writer.write(out.channelData);
      }
    } finally {
      decoder.free();
    }
    if (!writer) {
      throw new Error(`${file.name} contains no decodable MP3 frames`);
    }
    return writer.finish(sampleRate);
  }

  private static async _channelsOf(file: File): Promise<number> {
    const id3 = new Uint8Array(
      await file.slice(0, ID3_HEADER_BYTES).arrayBuffer(),
    );
    const hasId3 = String.fromCharCode(...id3.subarray(0, 3)) === "ID3";
    const start = hasId3
      ? ID3_HEADER_BYTES +
        ((id3[6] << 21) | (id3[7] << 14) | (id3[8] << 7) | id3[9]) +
        (id3[5] & ID3_FOOTER_FLAG ? ID3_HEADER_BYTES : 0)
      : 0;
    const bytes = new Uint8Array(
      await file.slice(start, start + FRAME_SCAN_BYTES).arrayBuffer(),
    );
    for (let i = 0; i + 4 <= bytes.length; i++) {
      if (!Mp3ToPcm._isFrameHeader(bytes, i)) continue;
      return bytes[i + 3] >> 6 === CHANNEL_MODE_MONO ? 1 : 2;
    }
    throw new Error(`${file.name} has no MPEG audio frame header`);
  }

  private static _isFrameHeader(bytes: Uint8Array, i: number) {
    const version = (bytes[i + 1] >> 3) & 0x03;
    const layer = (bytes[i + 1] >> 1) & 0x03;
    const bitrate = bytes[i + 2] >> 4;
    const sampleRate = (bytes[i + 2] >> 2) & 0x03;
    return (
      bytes[i] === 0xff &&
      (bytes[i + 1] & 0xe0) === 0xe0 &&
      version !== MPEG_VERSION_RESERVED &&
      layer !== LAYER_RESERVED &&
      bitrate !== BITRATE_INDEX_FREE &&
      bitrate !== BITRATE_INDEX_BAD &&
      sampleRate !== SAMPLE_RATE_INDEX_RESERVED
    );
  }
}
