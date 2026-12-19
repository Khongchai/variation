import { Queue } from "@/lib/queue";

export abstract class CodecWorkerBridgeBase<SETTINGS> {
  protected _queue = new Queue();
  public abstract currentSettings(): SETTINGS;

  public abstract dispose(): Promise<void>;

  public abstract encodeDecode(pcm: Float32Array[]): Promise<Float32Array[]>;

  public abstract reset(): Promise<void>;

  public abstract clone(): Promise<CodecWorkerBridgeBase<SETTINGS>>;

  /**
   * Returns the sample rate this codec is using. It might not be the one it was passed via SETTINGS
   * for example opus should receive 48khz instead of 44.1khz regardless.
   */
  public abstract sampleRate: number;

  public abstract resamplingRequired: boolean;
}
