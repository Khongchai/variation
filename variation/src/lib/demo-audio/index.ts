import { DecodedAudioSession } from "@/lib/pcm-source-file/opfs/entity/decoded-audio-session";
import { DecodedAudioStore } from "@/lib/pcm-source-file/opfs/store/decoded-audio-store";
import { WorkerWarmUp } from "@/lib/worker-warm-up";
import { DownloadToStoreRequest, DownloadToStoreResponse } from "./protocol";

const DEMO_AUDIO_BASE_URL = "https://asset.variation.app/";

export type DemoTrack = { name: string; bytes: number };

export const DEMO_TRACKS: DemoTrack[] = [
  { name: "Bobbie.wav", bytes: 10_233_928 },
  { name: "Winter Impromptu.wav", bytes: 7_619_308 },
  { name: "Shine.flac", bytes: 4_203_098 },
  { name: "Serenade on a Dream.flac", bytes: 3_571_499 },
  { name: "Neptune.flac", bytes: 45_117_282 },
];

export class DemoAudio {
  public static async download(
    track: DemoTrack,
    onProgress?: (ratio: number) => void,
  ): Promise<File> {
    onProgress?.(0);
    const session = await DecodedAudioSession.claim();
    const request: DownloadToStoreRequest = {
      type: "download",
      url: DEMO_AUDIO_BASE_URL + encodeURIComponent(track.name),
      session,
      name: track.name,
      expectedBytes: track.bytes,
    };
    const worker = new Worker(new URL("./worker.ts", import.meta.url));
    try {
      await new Promise<void>((resolve, reject) => {
        worker.onmessage = (event: MessageEvent<DownloadToStoreResponse>) => {
          switch (event.data.type) {
            case "progress":
              onProgress?.(event.data.ratio);
              return;
            case "done":
              resolve();
              return;
            case "failed":
              reject(new Error(event.data.message));
              return;
            case "warmed":
              return;
          }
        };
        worker.onerror = (event) => reject(new Error(event.message));
        worker.postMessage(request);
      });
    } finally {
      worker.terminate();
    }
    const store = await DecodedAudioStore.open();
    return (await store.downloadHandleOf(session, track.name)).getFile();
  }

  public static warmUp(): Promise<void> {
    return WorkerWarmUp.run(
      new Worker(new URL("./worker.ts", import.meta.url)),
    );
  }

  public static formatOf(track: DemoTrack): string {
    return track.name.split(".").pop()?.toUpperCase() ?? "";
  }

  public static titleOf(track: DemoTrack): string {
    return track.name.replace(/\.[^.]+$/, "");
  }
}
