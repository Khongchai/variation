import { FlacOptions } from "@/lib/flaccodec/options";
import {
  createWavCodecWorker,
  WavCodecWorker,
} from "@/lib/wavcodec/create-worker";
import { CodecWorkerBridgeBase } from "../codec-worker-base";

export class FlacCodecWorkerBridge extends CodecWorkerBridgeBase<FlacOptions> {
  #client: WavCodecWorker;
  readonly #options: FlacOptions;
  public static async create(
    options: FlacOptions,
  ): Promise<FlacCodecWorkerBridge> {
    const client = await createWavCodecWorker(
      FlacOptions.toWavOptions(options),
    );
    return new FlacCodecWorkerBridge(client, options);
  }

  private constructor(client: WavCodecWorker, options: FlacOptions) {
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

  public clone(): Promise<CodecWorkerBridgeBase<FlacOptions>> {
    return FlacCodecWorkerBridge.create(this.#options);
  }

  public dispose(): Promise<void> {
    return this.#client.terminate();
  }

  public async reset(): Promise<void> {
    await this.#client.terminate();
    this.#client = await createWavCodecWorker(
      FlacOptions.toWavOptions(this.#options),
    );
  }
}
