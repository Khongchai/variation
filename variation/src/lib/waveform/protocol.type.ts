import { PCMSourceFileMessage } from "@/lib/pcm-source-file/message";

export type WaveformColors = {
  background: string;
  ruler: string;
  grid: string;
  wave: string;
  center: string;
  playhead: string;
  text: string;
};

export type WaveformView = {
  width: number;
  height: number;
  dpr: number;
  scrollBin: number;
  playheadBin: number;
  ghostBin: number | null;
};

export type WaveformInfo = {
  totalBins: number;
  samplesPerBin: number;
  sampleRate: number;
  durationSeconds: number;
};

export type MainToWaveformWorker =
  | {
      type: "init";
      canvas: OffscreenCanvas;
      source: PCMSourceFileMessage;
      samplesPerBin: number;
      fitWidth: number;
      colors: WaveformColors;
    }
  | { type: "view"; view: WaveformView }
  | { type: "fit"; fitWidth: number };

export type WaveformWorkerToMain =
  | { type: "progress"; ratio: number }
  | { type: "ready"; info: WaveformInfo }
  | { type: "error"; message: string };
