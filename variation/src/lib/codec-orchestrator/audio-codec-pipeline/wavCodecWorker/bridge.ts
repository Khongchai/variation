import {
  createWavCodecWorker,
  WavCodecWorker,
} from "@/lib/wavcodec/create-worker";
import { WavOptions } from "@/lib/wavcodec/types";
import { CodecWorkerBridgeBase } from "../codec-worker-base";

export class WavCodecWorkerBridge extends CodecWorkerBridgeBase<WavOptions> {
  #client: WavCodecWorker;
  readonly #options: WavOptions;
  public static async create(
    options: WavOptions,
  ): Promise<WavCodecWorkerBridge> {
    const client = await createWavCodecWorker(options);
    return new WavCodecWorkerBridge(client, options);
  }

  private constructor(client: WavCodecWorker, options: WavOptions) {
    super();
    this.#client = client;
    this.#options = options;
  }

  public get sampleRate() {
    return this.#options.targetSampleRate;
  }

  public get resamplingRequired() {
    return this.#options.targetSampleRate !== this.#options.sampleRate;
  }

  public async encodeDecode(pcm: Float32Array[]): Promise<Float32Array[]> {
    if (pcm.length === 0) return [];
    const encoded = await this.#client.encode(pcm);
    return this.#client.decode(encoded);
  }

  public currentSettings() {
    return this.#options;
  }

  public clone(): Promise<CodecWorkerBridgeBase<WavOptions>> {
    return WavCodecWorkerBridge.create(this.#options);
  }

  public dispose(): Promise<void> {
    return this.#client.terminate();
  }

  public async reset(): Promise<void> {
    await this.#client.terminate();
    this.#client = await createWavCodecWorker(this.#options);
  }
}
