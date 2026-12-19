// @ts-nocheck

"use client";

import { createEncoderAndDecoder } from "@/lib/opuscodec/create";
import { OpusApplication } from "@/lib/opuscodec/types";
import { WaveFileReader } from "@/lib/wave/wave-file-reader";
import { WaveHeader } from "@/lib/wave/wave-header";
import { useEffect, useState } from "react";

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

      const selectedOpusSampleRate = 48_000;

      const { encoder, decoder } = await createEncoderAndDecoder({
        application: OpusApplication.OPUS_APPLICATION_AUDIO,
        numChannels: 2,
        sampleRate: selectedOpusSampleRate,
      });

      try {
        const totalFrames = header.totalSamplesPerChannel;
        const lefts: Float32Array[] = [];
        const rights: Float32Array[] = [];

        // sample rate here must match opus's set sample rate.
        const context = new AudioContext({
          sampleRate: selectedOpusSampleRate,
          latencyHint: "balanced",
        });

        // compute required chunk to read in order to obtain frameSize after resampling.
        // | chunkSize = ceil((48000 / 200) / (48000 / 44100))
        const chunkSize = Math.ceil(
          decoder.frameSize / (selectedOpusSampleRate / header.sampleRate),
        );
        for (let frame = 0; frame < totalFrames; frame += chunkSize) {
          const end = Math.min(frame + chunkSize, totalFrames);
          // audioReader has the original sample rate, so we read
          // chunkSize size
          const buf = await reader.readSamplesWithHeader(
            frame * header.numberOfChannels,
            end * header.numberOfChannels,
          );
          if (!buf || buf.length === 0) break;
          let decoded: AudioBuffer;
          let error = false;
          try {
            // then here, that chunkSize size gets turned into readSize size thx to resampling.
            // | readSize = floor(chunkSize * 48000 / 44100)
            decoded = await context.decodeAudioData(buf.buffer);
          } catch (e) {
            error = true;
          }
          if (error) {
            debugger;
          }

          let l = decoded!.getChannelData(0);
          let r = decoded!.getChannelData(1);
          if (l.length < decoder.frameSize) {
            const padded = new Float32Array(decoder.frameSize);
            padded.set(l);
            padded.fill(0, l.length);
            l = padded;
          }
          if (r.length < decoder.frameSize) {
            const padded = new Float32Array(decoder.frameSize);
            padded.set(r);
            padded.fill(0, r.length);
            r = padded;
          }
          const encoded = encoder.encode(l, r);
          if (!encoded) {
            return;
          }
          if (encoded.length > 0) {
            const data = decoder.decode(encoded)!;
            if (data.length) {
              lefts.push(data[0]);
              rights.push(data[1]);
            }
          }
        }

        const tail = encoder.flush();
        if (tail.length > 0) {
          const data = decoder.decode(tail);
          if (data[0]?.length) {
            lefts.push(data[0]);
            rights.push(data[1]);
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
        const newHeader = new WaveHeader(new Uint8Array(header.getRaw()));
        newHeader.changeSampleRate(selectedOpusSampleRate);
        const wav = new Uint8Array(newHeader.header.length + dataBytes);
        wav.set(newHeader.header);
        wav.set(new Uint8Array(interleaved.buffer), newHeader.header.length);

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
      </main>
    </div>
  );
}
