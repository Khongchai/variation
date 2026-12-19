import { CodecOrchestrator } from "./codec-orchestrator";

export class TrackSwitcher {
  readonly #durationMs: number;
  public static create(durationMs = 300) {
    return new TrackSwitcher(durationMs);
  }

  private constructor(durationMs: number) {
    this.#durationMs = durationMs;
  }

  public async switch(from: CodecOrchestrator, to: CodecOrchestrator) {
    if (!from.player.isPlaying()) {
      return;
    }
    const target = from.getVolume();
    to.setVolume(0);
    await to.player.play();
    await this.#crossfade(from, to, target);
    await from.player.pause();
    await from.dispose();
  }

  #crossfade(from: CodecOrchestrator, to: CodecOrchestrator, target: number) {
    return new Promise<void>((resolve) => {
      const start = performance.now();
      const tick = () => {
        const progress = Math.min(
          1,
          (performance.now() - start) / this.#durationMs,
        );
        const angle = (progress * Math.PI) / 2;
        from.setVolume(target * Math.cos(angle));
        to.setVolume(target * Math.sin(angle));
        if (progress >= 1) {
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      tick();
    });
  }
}
