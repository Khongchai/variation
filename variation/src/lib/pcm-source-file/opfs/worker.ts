/// <reference lib="webworker" />

import { loadFlacModule } from "@/lib/flaccodec/create";
import { loadOpusModule } from "@/lib/opuscodec/create";
import { FlacToPcm } from "./flac-to-pcm";
import { Mp3ToPcm } from "./mp3-to-pcm";
import { OpusToPcm } from "./opus-to-pcm";
import { PcmWavBitDepth, PcmWavWriter, WavSink } from "./pcm-wav-writer";
import {
  ConverterRequest,
  DecodeToStoreRequest,
  DecodeToStoreResponse,
} from "./protocol";
import { DecodedAudioStore } from "./store/decoded-audio-store";

function convert(
  file: File,
  sink: WavSink,
  onProgress: (ratio: number) => void,
) {
  const createWriter = (numberOfChannels: number, bitDepth?: PcmWavBitDepth) =>
    new PcmWavWriter(sink, numberOfChannels, bitDepth);
  const extension = file.name.split(".").pop()?.toLowerCase();
  switch (extension) {
    case "mp3":
      return Mp3ToPcm.convert(file, createWriter, onProgress);
    case "opus":
    case "ogg":
      return OpusToPcm.convert(file, createWriter, onProgress);
    case "flac":
      return FlacToPcm.convert(file, createWriter, onProgress);
    default:
      throw new Error(`Cannot decode .${extension} files`);
  }
}

async function decodeToStore(
  { file, key }: DecodeToStoreRequest,
  onProgress: (ratio: number) => void,
) {
  const store = await DecodedAudioStore.open();
  const handle = await (
    await store.handleOf(key, true)
  ).createSyncAccessHandle();
  try {
    await convert(file, handle, onProgress);
    handle.flush();
  } catch (error) {
    handle.close();
    await store.remove(key);
    throw error;
  }
  handle.close();
}

self.onmessage = async (event: MessageEvent<ConverterRequest>) => {
  const respond = (response: DecodeToStoreResponse) =>
    self.postMessage(response);
  const request = event.data;
  if (request.type === "warm") {
    try {
      await Promise.all([loadFlacModule(), loadOpusModule()]);
      respond({ type: "warmed" });
    } catch (error) {
      respond({
        type: "failed",
        message: error instanceof Error ? error.message : String(error),
      });
    }
    return;
  }
  let reportedPercent = -1;
  const reportProgress = (ratio: number) => {
    const percent = Math.floor(ratio * 100);
    if (percent === reportedPercent) return;
    reportedPercent = percent;
    respond({ type: "progress", ratio: percent / 100 });
  };
  try {
    await decodeToStore(request, reportProgress);
    respond({ type: "done" });
  } catch (error) {
    respond({
      type: "failed",
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
