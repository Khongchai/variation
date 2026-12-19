/// <reference lib="webworker" />

import { DecodedAudioStore } from "@/lib/pcm-source-file/opfs/store/decoded-audio-store";
import {
  DownloaderRequest,
  DownloadToStoreRequest,
  DownloadToStoreResponse,
} from "./protocol";

async function downloadToStore(
  { url, session, name, expectedBytes }: DownloadToStoreRequest,
  onProgress: (ratio: number) => void,
) {
  const response = await fetch(url);
  if (!response.ok || !response.body) {
    throw new Error(
      `${name} could not be downloaded (HTTP ${response.status})`,
    );
  }
  const total = Number(response.headers.get("Content-Length")) || expectedBytes;
  const store = await DecodedAudioStore.open();
  const handle = await (
    await store.downloadHandleOf(session, name, true)
  ).createSyncAccessHandle();
  try {
    handle.truncate(0);
    const reader = response.body.getReader();
    let written = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      handle.write(value, { at: written });
      written += value.byteLength;
      onProgress(Math.min(written / total, 1));
    }
    handle.flush();
  } finally {
    handle.close();
  }
}

self.onmessage = async (event: MessageEvent<DownloaderRequest>) => {
  const respond = (response: DownloadToStoreResponse) =>
    self.postMessage(response);
  const request = event.data;
  if (request.type === "warm") {
    respond({ type: "warmed" });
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
    await downloadToStore(request, reportProgress);
    respond({ type: "done" });
  } catch (error) {
    respond({
      type: "failed",
      message: error instanceof Error ? error.message : String(error),
    });
  }
};
