/* eslint-disable react-hooks/set-state-in-effect */
"use client";

import {
  AUDIO_BUFFER_POINTER_EVENT,
  AudioBufferPointerDetail,
  isAudioBufferDebugEnabled,
} from "@/lib/codec-orchestrator/audio-codec-pipeline/audio-buffer-debug";
import { useEffect, useRef, useState } from "react";

const SIZE = 220; // css px (square)
const PADDING = 34; // room for the tick numbers outside the ring

const POINTERS = [
  { key: "readOffset", label: "read", color: "#34d399" }, // emerald
  { key: "writeOffset", label: "write", color: "#38bdf8" }, // sky
  { key: "requestOffset", label: "request", color: "#fbbf24" }, // amber
] as const;

// 0 samples -> straight up, advancing clockwise.
function angleFor(offset: number, bufferSize: number): number {
  const wrapped = ((offset % bufferSize) + bufferSize) % bufferSize;
  return (wrapped / bufferSize) * Math.PI * 2 - Math.PI / 2;
}

function draw(
  ctx: CanvasRenderingContext2D,
  detail: AudioBufferPointerDetail,
): void {
  const { bufferSize, chunkSize, writeOffset } = detail;
  const cx = SIZE / 2;
  const cy = SIZE / 2;
  const radius = SIZE / 2 - PADDING;

  ctx.clearRect(0, 0, SIZE, SIZE);

  // Ring.
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,0.18)";
  ctx.stroke();

  // Moving, numbered chunk grid. Anchored to the write head so the whole grid
  // rotates with incoming data; each tick is labelled with its chunk index.
  const tickCount = Math.max(1, Math.round(bufferSize / chunkSize));
  ctx.font = "9px ui-monospace, monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (let i = 0; i < tickCount; i++) {
    const sample = writeOffset - i * chunkSize;
    if (sample < 0) continue;
    const a = angleFor(sample, bufferSize);
    const cos = Math.cos(a);
    const sin = Math.sin(a);

    ctx.beginPath();
    ctx.moveTo(cx + cos * (radius - 5), cy + sin * (radius - 5));
    ctx.lineTo(cx + cos * (radius + 5), cy + sin * (radius + 5));
    ctx.lineWidth = 1;
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.stroke();

    const chunkIndex = Math.floor(sample / chunkSize);
    ctx.fillStyle = "rgba(255,255,255,0.45)";
    ctx.fillText(
      String(chunkIndex),
      cx + cos * (radius + 16),
      cy + sin * (radius + 16),
    );
  }

  // Wrap seam. The numbered grid spans the whole ring, so the oldest tick lands
  // exactly one chunk clockwise of the newest (writeOffset) — that one-chunk slot
  // is where the chunk numbers jump (e.g. 102 -> 73). Mark it once the buffer has
  // actually wrapped at least once.
  if (writeOffset >= bufferSize) {
    const aNew = angleFor(writeOffset, bufferSize);
    const aOld = angleFor(writeOffset + chunkSize, bufferSize);
    const aMid = angleFor(writeOffset + chunkSize / 2, bufferSize);
    const cos = Math.cos(aMid);
    const sin = Math.sin(aMid);

    // Translucent wedge over the seam slot.
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, radius + 8, aNew, aOld);
    ctx.closePath();
    ctx.fillStyle = "rgba(244,63,94,0.16)"; // rose
    ctx.fill();

    // Dashed radial line down the middle of the seam.
    ctx.save();
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(cx + cos * radius * 0.25, cy + sin * radius * 0.25);
    ctx.lineTo(cx + cos * (radius + 10), cy + sin * (radius + 10));
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#f43f5e";
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#fb7185";
    ctx.font = "8px ui-monospace, monospace";
    ctx.fillText("wrap", cx + cos * (radius + 25), cy + sin * (radius + 25));
  }

  // Pointer markers.
  for (const p of POINTERS) {
    const a = angleFor(detail[p.key], bufferSize);
    const x = cx + Math.cos(a) * radius;
    const y = cy + Math.sin(a) * radius;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(x, y);
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = p.color;
    ctx.globalAlpha = 0.35;
    ctx.stroke();
    ctx.globalAlpha = 1;

    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fillStyle = p.color;
    ctx.fill();
  }
}

export function AudioBufferDebugRing() {
  // Resolve the flag once on the client so SSR/CSR markup matches.
  const [enabled, setEnabled] = useState(false);
  useEffect(() => setEnabled(isAudioBufferDebugEnabled()), []);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const latest = useRef<AudioBufferPointerDetail | null>(null);
  const rafRef = useRef<number | null>(null);
  const [detail, setDetail] = useState<AudioBufferPointerDetail | null>(null);

  useEffect(() => {
    if (!enabled) return;

    const onPointers = (e: Event) => {
      const d = (e as CustomEvent<AudioBufferPointerDetail>).detail;
      latest.current = d;
      // Coalesce bursts (write + request fire together) into one paint.
      if (rafRef.current != null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const canvas = canvasRef.current;
        const cur = latest.current;
        if (!canvas || !cur) return;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const dpr = window.devicePixelRatio || 1;
        if (canvas.width !== SIZE * dpr) {
          canvas.width = SIZE * dpr;
          canvas.height = SIZE * dpr;
          ctx.scale(dpr, dpr);
        }
        draw(ctx, cur);
        setDetail(cur);
      });
    };

    window.addEventListener(AUDIO_BUFFER_POINTER_EVENT, onPointers);
    return () => {
      window.removeEventListener(AUDIO_BUFFER_POINTER_EVENT, onPointers);
      if (rafRef.current != null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, [enabled]);

  if (!enabled) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 rounded-xl border border-white/10 bg-black/70 p-3 backdrop-blur-sm">
      <canvas
        ref={canvasRef}
        style={{ width: SIZE, height: SIZE, display: "block" }}
      />
      <div className="mt-2 flex flex-col gap-0.5 font-mono text-[10px] leading-tight">
        {POINTERS.map((p) => (
          <div key={p.key} className="flex items-center gap-1.5">
            <span
              className="inline-block h-2 w-2 rounded-full"
              style={{ background: p.color }}
            />
            <span className="text-white/50">{p.label}</span>
            <span className="ml-auto text-white/80">
              {detail ? detail[p.key].toLocaleString() : "–"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
