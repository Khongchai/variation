"use client";

import { ReactNode, useEffect, useMemo, useRef } from "react";

const BACKGROUND = "#0d1417";

const STOPS: Array<[number, [number, number, number]]> = [
  [0, [11, 11, 15]],
  [0.2, [30, 20, 80]],
  [0.45, [140, 30, 130]],
  [0.7, [240, 110, 50]],
  [0.88, [255, 200, 90]],
  [1, [255, 245, 220]],
];

function buildLut(): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < STOPS.length - 2 && t > STOPS[k + 1][0]) k++;
    const [t0, c0] = STOPS[k];
    const [t1, c1] = STOPS[k + 1];
    const f = (t - t0) / (t1 - t0);
    for (let c = 0; c < 3; c++) {
      lut[i * 3 + c] = c0[c] + (c1[c] - c0[c]) * f;
    }
  }
  return lut;
}

class SpectrogramSurface {
  readonly #canvas: HTMLCanvasElement;
  readonly #context: CanvasRenderingContext2D;
  readonly #scratch: HTMLCanvasElement;
  readonly #scratchContext: CanvasRenderingContext2D;
  public static create(canvas: HTMLCanvasElement): SpectrogramSurface | null {
    const context = canvas.getContext("2d");
    const scratch = document.createElement("canvas");
    const scratchContext = scratch.getContext("2d");
    if (!context || !scratchContext) return null;
    return new SpectrogramSurface(canvas, context, scratch, scratchContext);
  }

  readonly #lut = buildLut();
  #column: ImageData;
  #hasContent = false;

  private constructor(
    canvas: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    scratch: HTMLCanvasElement,
    scratchContext: CanvasRenderingContext2D,
  ) {
    this.#canvas = canvas;
    this.#context = context;
    this.#scratch = scratch;
    this.#scratchContext = scratchContext;
    this.#column = this.#context.createImageData(1, 1);
  }

  public fit() {
    const rect = this.#canvas.getBoundingClientRect();
    const width = Math.max(1, Math.floor(rect.width));
    const height = Math.max(1, Math.floor(rect.height));

    const previous = this.#snapshot();
    this.#canvas.width = width;
    this.#canvas.height = height;
    this.#context.fillStyle = BACKGROUND;
    this.#context.fillRect(0, 0, width, height);
    if (previous) {
      this.#context.imageSmoothingEnabled = false;
      this.#context.drawImage(
        previous,
        width - previous.width,
        0,
        previous.width,
        height,
      );
    }
    this.#column = this.#context.createImageData(1, height);
  }

  public paint(bins: Uint8Array) {
    const { width, height } = this.#canvas;
    this.#context.drawImage(this.#canvas, -1, 0);
    const data = this.#column.data;
    for (let y = 0; y < height; y++) {
      const bin = Math.min(
        bins.length - 1,
        Math.floor(((height - 1 - y) / height) * bins.length),
      );
      const v = bins[bin] * 3;
      const o = y * 4;
      data[o] = this.#lut[v];
      data[o + 1] = this.#lut[v + 1];
      data[o + 2] = this.#lut[v + 2];
      data[o + 3] = 255;
    }
    this.#context.putImageData(this.#column, width - 1, 0);
    this.#hasContent = true;
  }

  #snapshot(): HTMLCanvasElement | null {
    if (!this.#hasContent) return null;
    const { width, height } = this.#canvas;
    this.#scratch.width = width;
    this.#scratch.height = height;
    this.#scratchContext.drawImage(this.#canvas, 0, 0);
    return this.#scratch;
  }
}

export function Spectrogram({
  analyser,
  sampleRate,
  playing,
  cutoffHz,
  emptyLabel = "Preparing decoder…",
}: {
  analyser: AnalyserNode | null;
  sampleRate: number;
  playing: boolean;
  cutoffHz: number | null;
  emptyLabel?: ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const playingRef = useRef(playing);
  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  const nyquist = sampleRate / 2;
  const ticks = useMemo(() => {
    const out: number[] = [];
    for (let hz = 2000; hz < nyquist; hz += 2000) out.push(hz);
    return out;
  }, [nyquist]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !analyser) return;
    const surface = SpectrogramSurface.create(canvas);
    if (!surface) return;

    const bins = new Uint8Array(analyser.frequencyBinCount);
    let stopped = false;
    let raf = 0;

    surface.fit();
    const observer = new ResizeObserver(() => surface.fit());
    observer.observe(canvas);

    const draw = () => {
      if (stopped) return;
      if (playingRef.current) {
        analyser.getByteFrequencyData(bins);
        surface.paint(bins);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [analyser]);

  const cutoffTop =
    cutoffHz != null && cutoffHz > 0 && cutoffHz < nyquist
      ? `${(1 - cutoffHz / nyquist) * 100}%`
      : null;

  return (
    <div className="relative h-full w-full select-none">
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full"
        style={{ imageRendering: "pixelated" }}
      />

      <div className="pointer-events-none absolute inset-y-0 right-0 w-14">
        {ticks.map((hz) => (
          <div
            key={hz}
            className="absolute right-0 flex w-full items-center gap-1.5"
            style={{ top: `${(1 - hz / nyquist) * 100}%` }}
          >
            <span className="h-px flex-1 bg-white/10" />
            <span className="w-8 font-mono text-[10px] leading-none text-muted/70">
              {hz / 1000}k
            </span>
          </div>
        ))}
      </div>

      {cutoffTop && (
        <div
          className="pointer-events-none absolute inset-x-0 flex items-center gap-2 transition-[top] duration-300"
          style={{ top: cutoffTop }}
        >
          <span className="h-px flex-1 border-t border-dashed border-accent/80" />
          <span className="mr-14 rounded-[2px] bg-accent/20 px-1.5 py-0.5 font-mono text-[10px] leading-none text-accent">
            cutoff {(cutoffHz! / 1000).toFixed(cutoffHz! % 1000 ? 1 : 0)} kHz
          </span>
        </div>
      )}

      {!analyser && (
        <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">
          {emptyLabel}
        </div>
      )}
    </div>
  );
}
