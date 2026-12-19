import { DecodedAudioSession } from "./opfs/entity/decoded-audio-session";
import { DecodeToStoreRequest, DecodeToStoreResponse } from "./opfs/protocol";
import { DecodedAudioStore } from "./opfs/store/decoded-audio-store";
import { WorkerWarmUp } from "@/lib/worker-warm-up";
import { PCMSourceFile } from "./source";
import { WavSourceFile } from "./wav-file";

export class OPFSFile extends PCMSourceFile {
  public static async create(
    file: File,
    onProgress?: (ratio: number) => void,
  ): Promise<OPFSFile> {
    onProgress?.(0);
    const request: DecodeToStoreRequest = {
      type: "decode",
      file,
      key: {
        session: await DecodedAudioSession.claim(),
        file: crypto.randomUUID(),
      },
    };
    const worker = new Worker(new URL("./opfs/worker.ts", import.meta.url));
    try {
      await new Promise<void>((resolve, reject) => {
        worker.onmessage = (event: MessageEvent<DecodeToStoreResponse>) => {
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
    return new OPFSFile(file, await store.fileOf(request.key));
  }

  public static warmUp(): Promise<void> {
    return WorkerWarmUp.run(
      new Worker(new URL("./opfs/worker.ts", import.meta.url)),
    );
  }

  public static async sweepAbandoned() {
    await DecodedAudioSession.sweepAbandoned(await DecodedAudioStore.open());
  }

  readonly #wav: WavSourceFile;

  public constructor(
    file: File,
    public readonly decoded: File,
  ) {
    super(file);
    this.#wav = new WavSourceFile(decoded);
  }

  public override get size(): number {
    return this.decoded.size;
  }

  public get formatLabel(): string {
    const extension = this.file.name.split(".").pop()?.toLowerCase();
    return extension === "mp3" ? "MP3" : extension === "flac" ? "FLAC" : "Opus";
  }

  public readHeader(): Promise<Uint8Array> {
    return this.#wav.readHeader();
  }

  public readInto(
    from: number,
    into: Uint8Array<ArrayBuffer>,
  ): Promise<Uint8Array<ArrayBuffer>> {
    return this.#wav.readInto(from, into);
  }
}
