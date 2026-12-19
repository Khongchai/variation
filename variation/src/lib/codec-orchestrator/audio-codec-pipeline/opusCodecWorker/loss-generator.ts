import { BurstyLossGenerator } from "@/lib/lossgen/bursty-loss-generator";

export type LossGenMode = "random" | "burst" | "none";

export type LossStats = { total: number; lost: number };

export class LossGenerator {
  public static async create(
    mode: LossGenMode,
    // in opus_demo.c, this corresponds to either `loss_genperc `for burst or `packet_loss_perc` for random divides by 100
    lossGenRatio: number,
  ): Promise<LossGenerator> {
    switch (mode) {
      case "none":
        return new LossGenerator(
          () => false,
          () => {},
        );
      case "random":
        return new LossGenerator(
          () => Math.random() < lossGenRatio,
          () => {},
        );
      case "burst": {
        const bursty = await BurstyLossGenerator.create();
        return new LossGenerator(
          () => bursty.sample(lossGenRatio),
          () => bursty.dispose(),
        );
      }
      default:
        throw new Error(`Unknown loss gen mode: ${mode satisfies never}`);
    }
  }

  private constructor(
    public readonly lose: () => boolean,
    public readonly dispose: () => void,
  ) {}
}
