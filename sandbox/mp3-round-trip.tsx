// @ts-nocheck

"use client";

import { CodecOrchestrator } from "@/lib/codec-orchestrator";
import { createEncoderAndDecoder } from "@/lib/mp3codec";
import { WaveFileReader } from "@/lib/wave/wave-file-reader";
import { useEffect, useRef, useState } from "react";

const CHUNK_FRAMES = 1024;

function concatFloat(parts: Float32Array[]): Float32Array {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Float32Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function floatToInt16(f: number): number {
  const c = Math.max(-1, Math.min(1, f));
  return Math.max(-32768, Math.min(32767, Math.round(c * 32768)));
}

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const ref = useRef<null | CodecOrchestrator>(null);

  useEffect(() => {
    async function act() {
      if (!file) return;
      const reader = await WaveFileReader.create(file);
      const { header } = reader;
      if (header.bitsPerSample !== 16 || header.numberOfChannels !== 2) {
        throw new Error(
          `Expected 16-bit stereo WAV, got ${header.bitsPerSample}-bit ${header.numberOfChannels}ch`,
        );
      }

      const { encoder, decoder } = await createEncoderAndDecoder({
        bitRate: header.bitRate,
        numChannels: 1,
        quality: 7,
        sampleRate: header.sampleRate,
      });

      try {
        const totalFrames = header.totalSamplesPerChannel;
        const lefts: Float32Array[] = [];
        const rights: Float32Array[] = [];

        const context = new AudioContext({
          sampleRate: reader.header.sampleRate,
          latencyHint: "balanced",
        });

        for (let frame = 0; frame < totalFrames; frame += CHUNK_FRAMES) {
          const end = Math.min(frame + CHUNK_FRAMES, totalFrames);
          // readSamples indexes by Int16 element, not stereo frame
          const buf = await reader.readSamplesWithHeader(
            frame * header.numberOfChannels,
            end * header.numberOfChannels,
          );
          if (!buf || buf.length === 0) break;
          let decoded: AudioBuffer;
          let error = false;
          try {
            decoded = await context.decodeAudioData(buf.buffer);
          } catch (e) {
            error = true;
          }
          if (error) {
            debugger;
          }
          const mp3 = encoder.encode(
            decoded.getChannelData(0),
            decoded.getChannelData(1),
          );
          if (mp3.length > 0) {
            const { channelData: channels } = decoder.decode(mp3);
            if (channels[0]?.length) {
              lefts.push(channels[0]);
              rights.push(channels[1]);
            }
          }
        }

        const tail = encoder.flush();
        if (tail.length > 0) {
          const { channelData: channels } = decoder.decode(tail);
          if (channels[0]?.length) {
            lefts.push(channels[0]);
            rights.push(channels[1]);
          }
        }

        const left = concatFloat(lefts);
        const right = concatFloat(rights);
        const frames = Math.min(left.length, right.length);
        const interleaved = new Int16Array(frames * 2);
        for (let i = 0; i < frames; i++) {
          interleaved[i * 2] = floatToInt16(left[i]);
          interleaved[i * 2 + 1] = floatToInt16(right[i]);
        }

        const dataBytes = interleaved.byteLength;
        const wav = new Uint8Array(header.header.length + dataBytes);
        wav.set(header.header);
        wav.set(new Uint8Array(interleaved.buffer), header.header.length);

        const blob = new Blob([wav], { type: "audio/wav" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "out.wav";
        a.click();
        URL.revokeObjectURL(url);
      } finally {
        encoder.free();
        decoder.free();
      }
    }
    act();
  }, [file]);

  return (
    <div className="flex flex-col flex-1 items-center justify-center bg-zinc-50 font-sans dark:bg-black">
      <main className="flex flex-1 w-full max-w-3xl flex-col items-center justify-between py-32 px-16 bg-white dark:bg-black sm:items-start">
        <input
          type="file"
          accept=".wav"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
        />
        <button
          onClick={() => {
            if (!ref.current) return;
            ref.current.play();
          }}
        >
          Play
        </button>
      </main>
    </div>
  );
}
