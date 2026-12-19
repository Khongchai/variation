import { loadOpusModule } from "@/lib/opuscodec/create";
import { CNULL } from "@/lib/types";
import { OggPacketReader } from "./ogg-packet-reader";
import { PcmWavWriter } from "./pcm-wav-writer";

const DECODE_SAMPLE_RATE = 48_000;
const MAX_PACKET_FRAMES = 5760;
const OPUS_HEAD_CHANNELS_OFFSET = 9;
const OPUS_HEAD_PRE_SKIP_OFFSET = 10;
const OPUS_HEAD_MAPPING_FAMILY_OFFSET = 18;
const MAX_SUPPORTED_CHANNELS = 2;

export class OpusToPcm {
  public static async convert(
    file: File,
    createWriter: (numberOfChannels: number) => PcmWavWriter,
    onProgress?: (ratio: number) => void,
  ): Promise<void> {
    const packets = new OggPacketReader(file, (bytesRead) =>
      onProgress?.(bytesRead / file.size),
    );
    const head = await packets.next();
    if (!head) throw new Error(`${file.name} contains no Ogg packets`);
    const { channels, preSkip } = OpusToPcm.#readOpusHead(head.data);
    if (!(await packets.next())) {
      throw new Error(`${file.name} ends before its OpusTags packet`);
    }
    const writer = createWriter(channels);
    const opus = await loadOpusModule();
    const errorPtr = opus._malloc(4);
    const decoder = opus._opus_decoder_create(
      DECODE_SAMPLE_RATE,
      channels,
      errorPtr,
    );
    const error = opus.HEAP32[errorPtr >> 2];
    opus._free(errorPtr);
    if (error < 0 || decoder === CNULL) {
      throw new Error(`Could not create Opus decoder: ${error}`);
    }
    const outputPtr = opus._malloc(
      MAX_PACKET_FRAMES * channels * Float32Array.BYTES_PER_ELEMENT,
    );
    let inputPtr = CNULL;
    let inputCapacity = 0;
    let skipRemaining = preSkip;
    try {
      for (
        let packet = await packets.next();
        packet;
        packet = await packets.next()
      ) {
        if (packet.data.length > inputCapacity) {
          if (inputPtr !== CNULL) opus._free(inputPtr);
          inputPtr = opus._malloc(packet.data.length);
          inputCapacity = packet.data.length;
        }
        opus.HEAPU8.set(packet.data, inputPtr);
        const frames = opus._opus_decode_float(
          decoder,
          inputPtr,
          packet.data.length,
          outputPtr,
          MAX_PACKET_FRAMES,
          0,
        );
        if (frames < 0) throw new Error(`Opus decoding failed: ${frames}`);
        const skip = Math.min(skipRemaining, frames);
        skipRemaining -= skip;
        let keep = frames - skip;
        if (packet.lastPage) {
          const streamFrames = Math.max(0, packet.granule - preSkip);
          keep = Math.max(0, Math.min(keep, streamFrames - writer.totalFrames));
        }
        if (keep === 0) continue;
        const interleaved = new Float32Array(
          opus.HEAPF32.buffer,
          outputPtr,
          frames * channels,
        );
        writer.write(
          Array.from({ length: channels }, (_, c) => {
            const channel = new Float32Array(keep);
            for (let i = 0; i < keep; i++) {
              channel[i] = interleaved[(skip + i) * channels + c];
            }
            return channel;
          }),
        );
      }
    } finally {
      opus._opus_decoder_destroy(decoder);
      opus._free(outputPtr);
      if (inputPtr !== CNULL) opus._free(inputPtr);
    }
    if (writer.totalFrames === 0) {
      throw new Error(`${file.name} contains no Opus audio`);
    }
    writer.finish(DECODE_SAMPLE_RATE);
  }

  static #readOpusHead(packet: Uint8Array) {
    const magic = String.fromCharCode(...packet.subarray(0, 8));
    if (magic !== "OpusHead") {
      throw new Error("Ogg stream is not Opus: first packet is not OpusHead");
    }
    const channels = packet[OPUS_HEAD_CHANNELS_OFFSET];
    const family = packet[OPUS_HEAD_MAPPING_FAMILY_OFFSET];
    if (family !== 0 || channels > MAX_SUPPORTED_CHANNELS) {
      throw new Error(
        `Opus with ${channels} channels (mapping family ${family}) is not supported`,
      );
    }
    const view = new DataView(
      packet.buffer,
      packet.byteOffset,
      packet.byteLength,
    );
    return {
      channels,
      preSkip: view.getUint16(OPUS_HEAD_PRE_SKIP_OFFSET, true),
    };
  }
}
