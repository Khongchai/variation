import { DemoAudio } from "@/lib/demo-audio";
import { FLAC_WASM_URL } from "@/lib/flaccodec/wasm-url";
import { LAME_WASM_URL } from "@/lib/mp3codec/wasm-url";
import { OPUS_WASM_URL } from "@/lib/opuscodec/wasm-url";
import { OPFSFile } from "@/lib/pcm-source-file";

const CODEC_WASM_URLS = [LAME_WASM_URL, OPUS_WASM_URL, FLAC_WASM_URL];

export class CodecPrefetch {
  static #started = false;

  public static async start() {
    if (CodecPrefetch.#started) return;
    CodecPrefetch.#started = true;
    await Promise.all([
      CodecPrefetch.#warmWorker("converter", OPFSFile.warmUp),
      CodecPrefetch.#warmWorker("demo downloader", DemoAudio.warmUp),
    ]);
    for (const url of CODEC_WASM_URLS) {
      await CodecPrefetch.#warm(url);
    }
  }

  static async #warmWorker(label: string, warmUp: () => Promise<void>) {
    try {
      await warmUp();
    } catch (error) {
      console.warn(`Could not warm up the ${label}`, error);
    }
  }

  static async #warm(url: URL) {
    try {
      const response = await fetch(url, { priority: "low" });
      await response.arrayBuffer();
    } catch (error) {
      console.warn(`Could not prefetch ${url.pathname}`, error);
    }
  }
}
