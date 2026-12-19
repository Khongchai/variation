import { CodecWorkerBridgeBase } from "../codec-worker-base";

export class PassthroughWorkerBridge extends CodecWorkerBridgeBase<undefined> {
  public readonly resamplingRequired = false;

  public static create(sampleRate: number) {
    return new PassthroughWorkerBridge(sampleRate);
  }

  private constructor(public readonly sampleRate: number) {
    super();
  }

  public clone(): Promise<CodecWorkerBridgeBase<undefined>> {
    return Promise.resolve(PassthroughWorkerBridge.create(this.sampleRate));
  }

  public encodeDecode(pcm: Float32Array[]): Promise<Float32Array[]> {
    return Promise.resolve(pcm);
  }
  public currentSettings(): undefined {
    return undefined;
  }
  public dispose(): Promise<void> {
    return Promise.resolve();
  }

  public reset(): Promise<void> {
    return Promise.resolve();
  }
}
