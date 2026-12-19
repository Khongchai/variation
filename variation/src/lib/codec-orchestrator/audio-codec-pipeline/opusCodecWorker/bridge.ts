import { AudioDataChunker } from "@/lib/audio-data-chunker";
import {
  createOpusCodecWorker,
  OpusCodecWorker,
} from "@/lib/opuscodec/create-worker";
import {
  OpusPacketInfo,
  parseOpusToc,
  samePacketInfo,
} from "@/lib/opuscodec/toc";
import { OpusOptions } from "@/lib/opuscodec/types";
import { ReactiveValue } from "@/lib/reactive-value";
import { CodecWorkerBridgeBase } from "../codec-worker-base";
import { LossGenerator, LossStats } from "./loss-generator";
import { utils } from "./utils";

const opusValidSampleRates = [8, 12, 16, 24, 48].map((x) => x * 1000);

export class OpusCodecWorkerBridge extends CodecWorkerBridgeBase<OpusOptions> {
  #client: OpusCodecWorker;
  #usedOptions: OpusOptions;
  #originalOptions: OpusOptions;
  #lookahead: number;
  #lossGenerator: LossGenerator | null;
  public clone(): Promise<CodecWorkerBridgeBase<OpusOptions>> {
    const bridge = OpusCodecWorkerBridge.create({ ...this.#originalOptions });
    return bridge;
  }

  public get sampleRate(): number {
    return this.#usedOptions.sampleRate;
  }

  public static async create(
    options: OpusOptions,
  ): Promise<OpusCodecWorkerBridge> {
    const usedOptions = { ...options };

    usedOptions.sampleRate = (() => {
      let pickedSampleRate: number | null = null;
      for (let i = 0; i < opusValidSampleRates.length; i++) {
        if (options.sampleRate < opusValidSampleRates[i]) {
          pickedSampleRate = opusValidSampleRates[i];
        }
      }
      if (!pickedSampleRate) {
        pickedSampleRate =
          opusValidSampleRates[opusValidSampleRates.length - 1];
      }
      return pickedSampleRate;
    })();

    const client = await createOpusCodecWorker(usedOptions);
    const lookahead = await client.lookahead();

    const lossGenerator = await LossGenerator.create(
      options.loss.generation.genMode,
      options.loss.generation.ratio,
    );

    return new OpusCodecWorkerBridge(
      client,
      usedOptions,
      options,
      lookahead,
      lossGenerator,
    );
  }

  #firstRun = true;

  public readonly packetInfo = new ReactiveValue<OpusPacketInfo | null>(null);

  public readonly lossStats = new ReactiveValue<LossStats>({
    total: 0,
    lost: 0,
  });

  #dataChunker: AudioDataChunker;

  private constructor(
    client: OpusCodecWorker,
    usedOptions: OpusOptions,
    originalOptions: OpusOptions,
    lookahead: number,
    lossGenerator: LossGenerator | null,
  ) {
    super();
    this.#client = client;
    this.#usedOptions = usedOptions;
    this.#originalOptions = originalOptions;
    this.#lookahead = lookahead;
    this.#lossGenerator = lossGenerator;

    const frameSize = OpusOptions.calculateFrameSize(
      this.#usedOptions.sampleRate,
      this.#usedOptions.frameMs,
    );
    this.#dataChunker = new AudioDataChunker(
      this.#usedOptions.numChannels,
      frameSize,
    );
  }

  public get resamplingRequired() {
    const yup =
      this.#usedOptions.sampleRate !== this.#originalOptions.sampleRate;
    return yup;
  }

  // see buffer-management.png for the buffer design
  public async encodeDecode(data: Float32Array[]): Promise<Float32Array[]> {
    try {
      if (data.length === 0) return [];

      const decodeds: Array<Float32Array<ArrayBufferLike>[]> = [];
      for (const inputs of this.#dataChunker.chunk(data)) {
        const encoded = await this.#client.encode(inputs);
        const info = parseOpusToc(encoded);
        if (info && !samePacketInfo(info, this.packetInfo.value)) {
          this.packetInfo.value = info;
        }
        const lost = this.#lossGenerator?.lose() ?? false;
        const decoded = await this.#client.decode(lost ? undefined : encoded);
        if (this.#lossGenerator) {
          this.lossStats.value = {
            total: this.lossStats.value.total + 1,
            lost: this.lossStats.value.lost + (lost ? 1 : 0),
          };
        }
        decodeds.push(decoded);
      }

      const combined = utils.combineChunkedArrays(
        decodeds,
        this.#usedOptions.numChannels,
      );

      if (this.#firstRun) {
        return combined.map((x) => x.subarray(this.#lookahead));
      }
      return combined;
    } finally {
      this.#firstRun = false;
    }
  }

  public currentSettings() {
    return this.#usedOptions;
  }

  public async dispose(): Promise<void> {
    this.#lossGenerator?.dispose();
    await this.#client.terminate();
  }

  public async reset(): Promise<void> {
    await this.#client.terminate();
    this.#client = await createOpusCodecWorker(this.#usedOptions);
    this.#firstRun = true;
    this.#dataChunker.reset();
  }
}
