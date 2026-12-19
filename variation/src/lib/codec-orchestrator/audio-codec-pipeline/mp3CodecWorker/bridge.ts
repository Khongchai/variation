import {
  createMp3CodecWorker,
  Mp3CodecWorker,
} from "@/lib/mp3codec/create-worker";
import { LameOptions } from "@/lib/mp3codec/encoder";
import { CodecWorkerBridgeBase } from "../codec-worker-base";

export class Mp3CodecWorkerBridge extends CodecWorkerBridgeBase<LameOptions> {
  #client: Mp3CodecWorker;
  #options: LameOptions;
  public clone(): Promise<CodecWorkerBridgeBase<LameOptions>> {
    const bridge = Mp3CodecWorkerBridge.create(this.#options);
    return bridge;
  }

  /**
   * TODO handle other sample rates for mp3 (not sure if LAME autoamtically resamples.)
   */
  public get sampleRate(): number {
    return this.#options.sampleRate;
  }

  public get resamplingRequired() {
    return false;
  }

  /**
   * MPEG audio decoder delay, in samples. From LAME's own delay accounting
   * (libmp3lame/encoder.h): total encode→decode delay = encoder_delay + 528 + 1,
   * where 528 + 1 is the polyphase/MDCT filterbank delay on the decode side.
   */
  static readonly #DECODER_DELAY = 528 + 1;

  readonly #initialSkip: number;
  #remainingSamplesToSkip: number;

  public async encodeDecode(data: Float32Array[]): Promise<Float32Array[]> {
    const encoded = await this.#client.encode(data);
    // mpg123-decoder always return two channels. boo!
    let decoded = (await this.#client.decode(encoded)).channelData.slice(
      0,
      this.#options.numChannels,
    );

    // lame can return empty array so check first how many samples we need to drop
    // and deduct accordingly.
    if (this.#remainingSamplesToSkip > 0 && decoded.length > 0) {
      const available = decoded[0].length;
      const drop = Math.min(this.#remainingSamplesToSkip, available);
      if (drop > 0) {
        decoded = decoded.map((x) => x.subarray(drop));
        this.#remainingSamplesToSkip -= drop;
      }
    }

    return decoded;
  }

  public static async create(
    options: LameOptions,
  ): Promise<Mp3CodecWorkerBridge> {
    const client = await createMp3CodecWorker(options);
    const encoderDelay = await client.encoderDelay();
    const granules = await client.granules();
    return new Mp3CodecWorkerBridge(client, options, encoderDelay, granules);
  }

  private constructor(
    client: Mp3CodecWorker,
    options: LameOptions,
    encoderDelay: number,
    granules: 1 | 2,
  ) {
    super();
    this.#client = client;
    this.#options = options;
    this.#initialSkip =
      encoderDelay + Mp3CodecWorkerBridge.#DECODER_DELAY + granules * 576;
    this.#remainingSamplesToSkip = this.#initialSkip;
  }

  public currentSettings() {
    return this.#options;
  }

  public dispose(): Promise<void> {
    return this.#client.terminate();
  }

  public async reset(): Promise<void> {
    await this.#client.terminate();
    this.#client = await createMp3CodecWorker(this.#options);
    this.#remainingSamplesToSkip = this.#initialSkip;
  }
}
