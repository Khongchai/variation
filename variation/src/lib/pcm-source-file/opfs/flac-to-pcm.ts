import { loadFlacModule } from "@/lib/flaccodec/create";
import { PcmWavBitDepth, PcmWavWriter } from "./pcm-wav-writer";

const READ_BYTES = 1024 * 1024;

export type ReadBytesAt = (offset: number, length: number) => Uint8Array;

export class FlacToPcm {
  public static async convert(
    file: File,
    createWriter: (
      numberOfChannels: number,
      bitDepth: PcmWavBitDepth,
    ) => PcmWavWriter,
    onProgress?: (ratio: number) => void,
    // for testing
    readAt: ReadBytesAt = FlacToPcm.#readFileSync(file),
  ): Promise<void> {
    const flac = await loadFlacModule();
    const output: { writer: PcmWavWriter | null; sampleRate: number } = {
      writer: null,
      sampleRate: 0,
    };
    let offset = 0;
    let cache: Uint8Array = new Uint8Array(0);
    let cacheStart = 0;
    flac.flacPullInput = (buffer, length) => {
      if (offset >= file.size) return 0;
      if (offset >= cacheStart + cache.length) {
        cache = readAt(offset, READ_BYTES);
        cacheStart = offset;
        onProgress?.((offset + cache.length) / file.size);
      }
      const start = offset - cacheStart;
      const count = Math.min(length, cache.length - start);
      flac.HEAPU8.set(cache.subarray(start, start + count), buffer);
      offset += count;
      return count;
    };
    flac.flacPushOutput = (
      planar,
      frames,
      // assume sampleRate, bitsPerSample, and channels same throughout.
      channels,
      sampleRate,
      bitsPerSample,
    ) => {
      output.writer ??= createWriter(
        channels,
        FlacToPcm.#containerOf(bitsPerSample),
      );
      output.sampleRate = sampleRate;
      const first = planar >> 2;
      // planar is a LLLLL..RRRRR alignment. out is Float32Array and
      // each interation in Array.from reads the input from LLLLL then RRRRR
      const out = Array.from({ length: channels }, (_, c) => {
        const from = first + c * frames;
        const to = first + (c + 1) * frames;
        return flac.HEAPF32.subarray(from, to);
      });
      output.writer.write(out);
    };
    try {
      if (flac._variation_flac_convert() !== 0) {
        throw new Error(`${file.name} could not be decoded as FLAC`);
      }
    } finally {
      flac.flacPullInput = undefined;
      flac.flacPushOutput = undefined;
    }
    if (!output.writer) {
      throw new Error(`${file.name} contains no FLAC audio`);
    }
    output.writer.finish(output.sampleRate);
  }

  static #containerOf(bitsPerSample: number): PcmWavBitDepth {
    if (bitsPerSample <= 16) return 16;
    if (bitsPerSample <= 24) return 24;
    return 32;
  }

  static #readFileSync(file: File): ReadBytesAt {
    return (offset, length) =>
      new Uint8Array(
        new FileReaderSync().readAsArrayBuffer(
          file.slice(offset, offset + length),
        ),
      );
  }
}
