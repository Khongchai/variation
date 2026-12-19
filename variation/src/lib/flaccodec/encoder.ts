import { SincResampler } from "../codec-orchestrator/audio-codec-pipeline/resampler";
import { CNULL, CPointer } from "../types";
import { WavEncoder } from "../wavcodec/encoder";
import { loadFlacModule } from "./create";
import { FlacOptions } from "./options";
import { FlacModule } from "./types";

export type FlacEncoderResult = {
  data: Uint8Array<ArrayBuffer>;
  header: Uint8Array<ArrayBuffer>;
};

export class FlacEncoder {
  readonly #flac: FlacModule;
  #encoder: CPointer;
  public static async create(options: FlacOptions): Promise<FlacEncoder> {
    const flac = await loadFlacModule();
    const encoder = flac._variation_flac_encoder_create(
      options.targetSampleRate,
      FlacOptions.outputChannels(options),
      options.bitDepth,
      options.compressionLevel,
    );
    if (encoder === CNULL) {
      throw new Error("FLAC encoder could not be created");
    }
    return new FlacEncoder(flac, encoder, options);
  }

  readonly #quantizer: WavEncoder;
  readonly #resampler: SincResampler | null;
  readonly #channels: number;
  #input: CPointer = CNULL;
  #inputCapacity = 0;

  private constructor(
    flac: FlacModule,
    encoder: CPointer,
    options: FlacOptions,
  ) {
    this.#flac = flac;
    this.#encoder = encoder;
    this.#quantizer = new WavEncoder(FlacOptions.toWavOptions(options));
    this.#channels = FlacOptions.outputChannels(options);
    this.#resampler =
      options.targetSampleRate === options.sampleRate
        ? null
        : SincResampler.create(
            options.sampleRate,
            options.targetSampleRate,
            options.numChannels,
          );
  }

  public get headerBytes(): number {
    return this.#flac._variation_flac_encoder_header_length(this.#encoder);
  }

  public encode(channels: Float32Array[]): Uint8Array<ArrayBuffer> {
    const pcm = this.#resampler ? this.#resampler.process(channels) : channels;
    this.#process(pcm);
    return this.#takeOutput();
  }

  public finish(): FlacEncoderResult {
    if (this.#resampler) this.#process(this.#resampler.flush());
    if (this.#flac._variation_flac_encoder_finish(this.#encoder) !== 0) {
      throw new Error("FLAC encoder could not finish the stream");
    }
    const data = this.#takeOutput();
    const pointer = this.#flac._variation_flac_encoder_header(this.#encoder);
    const header = this.#flac.HEAPU8.slice(pointer, pointer + this.headerBytes);
    return { data, header };
  }

  public free() {
    if (this.#encoder === CNULL) return;
    this.#flac._variation_flac_encoder_destroy(this.#encoder);
    this.#flac._free(this.#input);
    this.#encoder = CNULL;
  }

  #process(channels: Float32Array[]) {
    const frames = channels[0]?.length ?? 0;
    if (frames === 0) return;
    const samples = this.#integersOf(this.#quantizer.encode(channels));
    this.#reserveInput(samples.length);
    this.#flac.HEAP32.set(samples, this.#input >> 2);
    if (
      this.#flac._variation_flac_encoder_encode(
        this.#encoder,
        this.#input,
        frames,
      ) !== 0
    ) {
      throw new Error("FLAC encoder rejected the samples");
    }
  }

  #integersOf(bytes: Uint8Array): Int32Array {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const bytesPerSample = this.#quantizer.bytesPerFrame / this.#channels;
    const out = new Int32Array(bytes.byteLength / bytesPerSample);
    for (let i = 0, at = 0; i < out.length; i++, at += bytesPerSample) {
      out[i] =
        bytesPerSample === 2
          ? view.getInt16(at, true)
          : (view.getInt8(at + 2) << 16) | view.getUint16(at, true);
    }
    return out;
  }

  #takeOutput(): Uint8Array<ArrayBuffer> {
    const pointer = this.#flac._variation_flac_encoder_output(this.#encoder);
    const length = this.#flac._variation_flac_encoder_output_length(
      this.#encoder,
    );
    const out = this.#flac.HEAPU8.slice(pointer, pointer + length);
    this.#flac._variation_flac_encoder_clear_output(this.#encoder);
    return out;
  }

  #reserveInput(samples: number) {
    if (samples <= this.#inputCapacity) return;
    this.#flac._free(this.#input);
    this.#input = this.#flac._malloc(samples * Int32Array.BYTES_PER_ELEMENT);
    this.#inputCapacity = samples;
  }
}
