// @ts-nocheck

"use client";

import { Mp3Encoder } from "@/mp3encoder";
import { EncoderDecoderWorkerBridge } from "@/worker/encoder-decoder/bridge";
import { useEffect, useRef, useState } from "react";

export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const worker = useRef<EncoderDecoderWorkerBridge | null>(null);

  useEffect(() => {
    if (!file) return;
    const ctx = new AudioContext();
    let source: AudioBufferSourceNode | null = null;

    file
      .slice(88, 882000000)
      .arrayBuffer()
      .then(async (buf) => {
        const lame = await Mp3Encoder.create({
          bitRate: 16,
          numChannels: 2,
          quality: 1,
          sampleRate: 44100,
        });
        return [lame, buf] as const;
      })
      .then(async ([lame, buf]) => {
        const data = await ctx.decodeAudioData(buf);
        const left = data.getChannelData(0);
        const right = data.getChannelData(1);

        const mp3: Uint8Array[] = [];
        const processed = lame.process(left, right);
        mp3.push(processed);

        const remaining = lame.flush();
        mp3.push(remaining);
        const processedSize = mp3.reduce((prev, cur) => prev + cur.length, 0);
        const result = new Uint8Array(processedSize);
        let acc = 0;
        for (let i = 0; i < mp3.length; i++) {
          result.set(mp3[i], acc);
          acc += mp3[i].length;
        }

        const result = lame.processInterleavedInt16(new Int16Array(buf));
        const remaining = lame.flush();
        const all = new Uint8Array(result.length + remaining.length);
        all.set(result);
        all.set(remaining, result.length);
        // we definitely want to turn into wavs here so that we can do visualization and whatnot.
        const audioOut = await ctx.decodeAudioData(all.buffer as ArrayBuffer);
        source = ctx.createBufferSource();
        source.buffer = audioOut;
        source.connect(ctx.destination);
        source.start();
      });

    return () => {
      source?.stop();
      ctx.close();
    };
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
