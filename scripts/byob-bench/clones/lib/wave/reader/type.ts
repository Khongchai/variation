import { AudioFileInfo } from "../info/type";

export abstract class PcmStream {
  public constructor(
    /**
     Maximum number of sample frame to be read per readPcmData call.
     This guarantee can be used for memory optimization if needed.
    */
    protected _maxRead: number,
  ) {}
  /**
   * Should return null if no more samples to give otherwise always return
   * empty array even if it's an array with a single sample.
   *
   * This method can be assumed to always read forward.
   */
  abstract readPcmData(
    fromFrame: number,
    toFrame: number,
  ): Promise<Float32Array[] | null>;

  abstract get info(): AudioFileInfo;
}
