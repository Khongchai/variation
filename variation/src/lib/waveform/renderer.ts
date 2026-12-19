import { Peaks } from "./peaks";
import { WaveformColors, WaveformView } from "./protocol.type";

const RULER_HEIGHT = 14;
const TICK_STEPS_SECONDS = [0.1, 0.25, 0.5, 1, 2, 5, 10, 30, 60];
const MIN_TICK_SPACING_PX = 72;

export class WaveformRenderer {
  readonly #canvas: OffscreenCanvas;
  readonly #colors: WaveformColors;
  readonly #context: OffscreenCanvasRenderingContext2D;
  #peaks: Peaks | null = null;
  #progress = 0;
  #view: WaveformView | null = null;
  #scheduled = false;

  public constructor(canvas: OffscreenCanvas, colors: WaveformColors) {
    this.#canvas = canvas;
    this.#colors = colors;
    const context = this.#canvas.getContext("2d");
    if (!context) throw new Error("2d context unavailable");
    this.#context = context;
  }

  public setProgress(ratio: number) {
    this.#progress = ratio;
    this.#schedule();
  }

  public setPeaks(peaks: Peaks) {
    this.#peaks = peaks;
    this.#schedule();
  }

  public setView(view: WaveformView) {
    this.#view = view;
    this.#schedule();
  }

  #schedule() {
    if (this.#scheduled) return;
    this.#scheduled = true;
    setTimeout(() => {
      this.#scheduled = false;
      this.#draw();
    }, 0);
  }

  #draw() {
    const view = this.#view;
    if (!view || view.width === 0 || view.height === 0) return;
    const pixelWidth = Math.round(view.width * view.dpr);
    const pixelHeight = Math.round(view.height * view.dpr);
    if (this.#canvas.width !== pixelWidth) this.#canvas.width = pixelWidth;
    if (this.#canvas.height !== pixelHeight) this.#canvas.height = pixelHeight;

    const ctx = this.#context;
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = this.#colors.background;
    ctx.fillRect(0, 0, view.width, view.height);

    if (!this.#peaks) {
      this.#drawLoading(view);
      return;
    }
    this.#drawRuler(view, this.#peaks);
    this.#drawWave(view, this.#peaks);
    if (view.ghostBin !== null) this.#drawPlayhead(view, view.ghostBin, true);
    this.#drawPlayhead(view, view.playheadBin, false);
  }

  #drawLoading(view: WaveformView) {
    const ctx = this.#context;
    ctx.fillStyle = this.#colors.text;
    ctx.font = "11px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(
      `analysing waveform… ${Math.round(this.#progress * 100)}%`,
      view.width / 2,
      view.height / 2,
    );
    ctx.fillStyle = this.#colors.playhead;
    ctx.fillRect(0, view.height - 2, view.width * this.#progress, 2);
  }

  #drawRuler(view: WaveformView, peaks: Peaks) {
    const ctx = this.#context;
    ctx.fillStyle = this.#colors.ruler;
    ctx.fillRect(0, 0, view.width, RULER_HEIGHT);

    const pxPerSecond = peaks.sampleRate / peaks.samplesPerBin;
    const step =
      TICK_STEPS_SECONDS.find((s) => s * pxPerSecond >= MIN_TICK_SPACING_PX) ??
      TICK_STEPS_SECONDS[TICK_STEPS_SECONDS.length - 1];
    const startSeconds = view.scrollBin / pxPerSecond;
    const endSeconds = (view.scrollBin + view.width) / pxPerSecond;
    const first = Math.floor(startSeconds / step) * step;

    ctx.font = "10px ui-monospace, monospace";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let t = first; t <= endSeconds; t += step) {
      if (t < 0) continue;
      const x = Math.round((t - startSeconds) * pxPerSecond) + 0.5;
      ctx.strokeStyle = this.#colors.grid;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, view.height);
      ctx.stroke();
      ctx.fillStyle = this.#colors.text;
      ctx.fillText(this.#formatTime(t, step), x + 4, RULER_HEIGHT / 2);
    }
  }

  #drawWave(view: WaveformView, peaks: Peaks) {
    const ctx = this.#context;
    const top = RULER_HEIGHT;
    const height = view.height - RULER_HEIGHT;
    const center = top + height / 2;
    const amplitude = height / 2 - 2;
    const firstBin = Math.max(0, Math.floor(view.scrollBin));
    const lastBin = Math.min(peaks.binCount - 1, firstBin + view.width);
    if (lastBin < firstBin) return;

    ctx.beginPath();
    for (let bin = firstBin; bin <= lastBin; bin++) {
      const x = bin - view.scrollBin;
      const y = center - peaks.max[bin] * amplitude;
      if (bin === firstBin) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    for (let bin = lastBin; bin >= firstBin; bin--) {
      ctx.lineTo(bin - view.scrollBin, center - peaks.min[bin] * amplitude);
    }
    ctx.closePath();
    ctx.fillStyle = this.#colors.wave;
    ctx.fill();

    ctx.strokeStyle = this.#colors.center;
    ctx.beginPath();
    ctx.moveTo(0, Math.round(center) + 0.5);
    ctx.lineTo(view.width, Math.round(center) + 0.5);
    ctx.stroke();
  }

  #drawPlayhead(view: WaveformView, bin: number, ghost: boolean) {
    const x = Math.round(bin - view.scrollBin) + 0.5;
    if (x < -8 || x > view.width + 8) return;
    const ctx = this.#context;
    ctx.save();
    ctx.strokeStyle = this.#colors.playhead;
    ctx.fillStyle = this.#colors.playhead;
    ctx.globalAlpha = ghost ? 0.55 : 1;
    ctx.lineWidth = 1.5;
    if (ghost) ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(x, RULER_HEIGHT);
    ctx.lineTo(x, view.height);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(x - 6, 1);
    ctx.lineTo(x + 6, 1);
    ctx.lineTo(x, RULER_HEIGHT - 1);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  #formatTime(seconds: number, step: number) {
    const minutes = Math.floor(seconds / 60);
    const rest = seconds - minutes * 60;
    if (step < 1) {
      return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
    }
    return `${minutes}:${String(Math.round(rest)).padStart(2, "0")}`;
  }
}
