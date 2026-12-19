"use client";

import { CodecOrchestrator } from "@/lib/codec-orchestrator";
import { WaveformWorkerBridge } from "@/lib/waveform/bridge";
import {
  WaveformColors,
  WaveformInfo,
  WaveformView,
} from "@/lib/waveform/protocol.type";
import { useEffect, useRef } from "react";
import { PCMSourceFile } from "@/lib/pcm-source-file";

const EDGE_ZONE_PX = 32;
const FOLLOW_SUSPEND_MS = 4000;
const REFIT_DEBOUNCE_MS = 150;
const SCROLL_SMOOTHING = 0.1;
const SCROLL_SETTLED_BINS = 0.5;
const PLAYHEAD_SMOOTHING = 0.1;
const PLAYHEAD_SETTLED_SECONDS = 0.002;

export class WaveformSeekController {
  readonly #bridge: WaveformWorkerBridge;
  readonly #onSeek: (seconds: number) => void;
  #info: WaveformInfo | null = null;
  #width = 0;
  #height = 0;
  #dpr = 1;
  #scrollBin = 0;
  #reportedSeconds = 0;
  #shownSeconds = 0;
  #playing = false;
  #drag: { x: number } | null = null;
  #ghostBin: number | null = null;
  #frame: number | null = null;
  #lastSent = "";
  #followSuspendedUntil = 0;
  #followOnce = false;

  public constructor(
    bridge: WaveformWorkerBridge,
    onSeek: (seconds: number) => void,
  ) {
    this.#bridge = bridge;
    this.#onSeek = onSeek;
    this.#frame = requestAnimationFrame(this.#tick);
  }

  public get dragging() {
    return this.#drag !== null;
  }

  public setInfo(info: WaveformInfo) {
    this.#info = info;
    this.#render();
  }

  public resize(width: number, height: number, dpr: number) {
    this.#width = Math.floor(width);
    this.#height = Math.floor(height);
    this.#dpr = dpr;
    this.#scrollBin = this.#clampScroll(this.#scrollBin);
    this.#render();
  }

  public setPlaying(playing: boolean) {
    this.#playing = playing;
    this.#render();
  }

  public reportPosition(seconds: number) {
    this.#reportedSeconds = seconds;
    if (!this.#playing) this.#followOnce = true;
  }

  public pointerDown(x: number) {
    if (!this.#info) return;
    this.#drag = { x };
    this.#ghostBin = this.#clampBin(this.#scrollBin + x);
    this.#render();
  }

  public pointerMove(x: number) {
    if (!this.#drag) return;
    this.#drag.x = x;
    this.#ghostBin = this.#clampBin(this.#scrollBin + x);
    this.#render();
  }

  public pointerUp() {
    if (!this.#drag || this.#ghostBin === null || !this.#info) return;
    const seconds = this.#ghostBin / this.#binsPerSecond();
    this.#drag = null;
    this.#ghostBin = null;
    this.#onSeek(seconds);
    this.#render();
  }

  public cancelDrag() {
    this.#drag = null;
    this.#ghostBin = null;
    this.#render();
  }

  public wheel(deltaPx: number) {
    this.#scrollBin = this.#clampScroll(this.#scrollBin + deltaPx);
    this.#followSuspendedUntil = performance.now() + FOLLOW_SUSPEND_MS;
    this.#followOnce = false;
    this.#render();
  }

  public get reportedSeconds() {
    return this.#reportedSeconds;
  }

  public dispose() {
    if (this.#frame !== null) cancelAnimationFrame(this.#frame);
    this.#frame = null;
  }

  #binsPerSecond() {
    if (!this.#info) return 1;
    return this.#info.sampleRate / this.#info.samplesPerBin;
  }

  #totalBins() {
    return this.#info?.totalBins ?? 0;
  }

  #clampScroll(value: number) {
    const max = Math.max(0, this.#totalBins() - this.#width);
    return Math.min(max, Math.max(0, value));
  }

  #clampBin(value: number) {
    return Math.min(this.#totalBins(), Math.max(0, value));
  }

  #playheadBin() {
    return this.#shownSeconds * this.#binsPerSecond();
  }

  #followStep() {
    if (this.#drag || this.#width === 0) return;
    const active =
      this.#followOnce ||
      (this.#playing && performance.now() >= this.#followSuspendedUntil);
    if (!active) return;
    const targetBin = this.#reportedSeconds * this.#binsPerSecond();
    const desiredScroll = this.#clampScroll(targetBin - this.#width / 2);
    const gap = desiredScroll - this.#scrollBin;
    if (Math.abs(gap) <= SCROLL_SETTLED_BINS) {
      this.#scrollBin = desiredScroll;
      this.#followOnce = false;
      return;
    }
    this.#scrollBin += gap * SCROLL_SMOOTHING;
  }

  #autoScroll() {
    if (!this.#drag) return;
    const x = this.#drag.x;
    const step = this.#width * 0.03 + 1;
    if (x > this.#width - EDGE_ZONE_PX) {
      const strength = (x - (this.#width - EDGE_ZONE_PX)) / EDGE_ZONE_PX;
      this.#scrollBin = this.#clampScroll(this.#scrollBin + strength * step);
    } else if (x < EDGE_ZONE_PX) {
      const strength = (EDGE_ZONE_PX - x) / EDGE_ZONE_PX;
      this.#scrollBin = this.#clampScroll(this.#scrollBin - strength * step);
    }
    this.#ghostBin = this.#clampBin(this.#scrollBin + x);
  }

  #approachReported() {
    const gap = this.#reportedSeconds - this.#shownSeconds;
    if (Math.abs(gap) <= PLAYHEAD_SETTLED_SECONDS) {
      this.#shownSeconds = this.#reportedSeconds;
      return;
    }
    this.#shownSeconds += gap * PLAYHEAD_SMOOTHING;
  }

  readonly #tick = () => {
    this.#approachReported();
    this.#autoScroll();
    this.#followStep();
    this.#render();
    this.#frame = requestAnimationFrame(this.#tick);
  };

  #render() {
    if (this.#width === 0 || this.#height === 0) return;
    const playheadBin = this.#playheadBin();
    const view: WaveformView = {
      width: this.#width,
      height: this.#height,
      dpr: this.#dpr,
      scrollBin: Math.round(this.#scrollBin),
      playheadBin: Math.round(playheadBin),
      ghostBin: this.#ghostBin === null ? null : Math.round(this.#ghostBin),
    };
    const key = JSON.stringify(view);
    if (key === this.#lastSent) return;
    this.#lastSent = key;
    this.#bridge.setView(view);
  }
}

function readColors(): WaveformColors {
  const style = getComputedStyle(document.documentElement);
  const token = (name: string) => style.getPropertyValue(name).trim();
  return {
    background: token("--lcd"),
    ruler: token("--chrome"),
    grid: "rgba(255, 255, 255, 0.08)",
    wave: "#cdd6db",
    center: "rgba(255, 255, 255, 0.18)",
    playhead: token("--accent"),
    text: token("--muted"),
  };
}

export function WaveformSeek({
  file,
  orchestrator,
  playing,
  samplesPerBin = 2000,
  height = 72,
}: {
  file: PCMSourceFile;
  orchestrator: CodecOrchestrator;
  playing: boolean;
  samplesPerBin?: number;
  height?: number;
}) {
  const container = useRef<HTMLDivElement>(null);
  const controller = useRef<WaveformSeekController | null>(null);

  useEffect(() => {
    const host = container.current;
    if (!host) return;
    const previous = Array.from(host.querySelectorAll("canvas"));
    const canvas = document.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.inset = "0";
    canvas.style.width = "100%";
    canvas.style.height = `${height}px`;
    canvas.style.touchAction = "none";
    canvas.className = "cursor-ew-resize select-none";
    host.prepend(canvas);
    const retirePrevious = () => {
      requestAnimationFrame(() =>
        requestAnimationFrame(() => previous.forEach((c) => c.remove())),
      );
    };

    const waveformWorkerBridge = WaveformWorkerBridge.create(
      canvas,
      file,
      samplesPerBin,
      host.clientWidth,
      readColors(),
    );
    const seek = new WaveformSeekController(waveformWorkerBridge, (seconds) => {
      void orchestrator.player.seekToSeconds(seconds);
    });
    controller.current = seek;

    const unsubscribeBridge = waveformWorkerBridge.sub((e) => {
      if (e.type === "ready") {
        seek.setInfo(e.info);
        retirePrevious();
      }
      if (e.type === "error") {
        console.error(`Waveform: ${e.message}`);
        retirePrevious();
      }
    });
    const unsubscribePosition = orchestrator.positionAsSeconds.subscribe(
      (seconds) => seek.reportPosition(seconds),
    );
    let fitTimer = 0;
    const observer = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width;
      seek.resize(width, height, window.devicePixelRatio);
      window.clearTimeout(fitTimer);
      fitTimer = window.setTimeout(
        () => waveformWorkerBridge.fit(Math.floor(width)),
        REFIT_DEBOUNCE_MS,
      );
    });
    observer.observe(host);
    seek.resize(host.clientWidth, height, window.devicePixelRatio);

    const localX = (e: PointerEvent) =>
      e.clientX - canvas.getBoundingClientRect().left;
    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      seek.pointerDown(localX(e));
    };
    const onPointerMove = (e: PointerEvent) => seek.pointerMove(localX(e));
    const onPointerUp = () => seek.pointerUp();
    const onPointerCancel = () => seek.cancelDrag();
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const delta =
        Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      seek.wheel(delta);
    };
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerCancel);
    canvas.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerCancel);
      canvas.removeEventListener("wheel", onWheel);
      observer.disconnect();
      window.clearTimeout(fitTimer);
      unsubscribePosition();
      unsubscribeBridge();
      seek.dispose();
      waveformWorkerBridge.dispose();
      controller.current = null;
    };
  }, [file, orchestrator, samplesPerBin, height]);

  useEffect(() => {
    controller.current?.setPlaying(playing);
  }, [playing]);

  return (
    <div
      ref={container}
      role="img"
      aria-label="Waveform. Drag the playhead to seek."
      className="fl-lcd relative overflow-hidden"
      style={{ height }}
    />
  );
}
