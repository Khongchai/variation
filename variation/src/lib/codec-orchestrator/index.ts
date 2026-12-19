import { LameOptions } from "../mp3codec/encoder";
import { OpusOptions } from "../opuscodec/types";
import { ReactiveValue } from "../reactive-value";
import { Dispose, SimpleEventBus } from "../simple-event-bus";
import { FlacOptions } from "../flaccodec/options";
import { WavOptions } from "../wavcodec/types";
import { FlacCodecWorkerBridge } from "./audio-codec-pipeline/flacCodecWorker/bridge";
import { PCMSourceFile } from "../pcm-source-file";
import { WaveFileInfo } from "../wave/info/wave-file-info";
import { PcmStream } from "../wave/reader/type";
import { WaveReader } from "../wave/reader/wave-reader";
import { AudioCodecPipeline } from "./audio-codec-pipeline";
import { CodecWorkerBridgeBase } from "./audio-codec-pipeline/codec-worker-base";
import { Mp3CodecWorkerBridge } from "./audio-codec-pipeline/mp3CodecWorker/bridge";
import { OpusCodecWorkerBridge } from "./audio-codec-pipeline/opusCodecWorker/bridge";
import { WavCodecWorkerBridge } from "./audio-codec-pipeline/wavCodecWorker/bridge";
import { AudioWorkletNodeBridge } from "./native-to-webview-audio/bridge";

export type OrchestratorEvent = {
  type: "playing" | "paused" | "sought" | "stopped";
};

/**
 * Manages communication between the audio worklet node and the mp3 worker bridge.
 *
 * This module is a HUB. It should not publish its own events. Forward events ONLY.
 */
export class CodecOrchestrator {
  #pcmStream: PcmStream;
  #codecPipeline: AudioCodecPipeline;
  #gain: GainNode;
  #context: AudioContext;
  #bus: SimpleEventBus<OrchestratorEvent> = new SimpleEventBus();
  /**
   * Main factory method for creating the orchestrator.
   */
  public static async create(
    file: PCMSourceFile,
    startingCodec: "mp3" | "opus" | "wav" | "flac",
    middlewares?: (context: AudioNode) => AudioNode,
  ): Promise<CodecOrchestrator> {
    const audioFileInfo = await WaveFileInfo.fromSource(file);

    const context = new AudioContext({
      // reminder, this sample rate is a hint to the internal audio context's resampler.
      // let's do two scenario given original audio at 44.1khz:
      // sampleRate here is 44.1khz (matches)
      // sampleRate here is 48khz (different)
      //
      // chrome will automatically resample all output after decodeAudioData to be in the required sample rate.
      // for 44.1khz, decoding 1024 samples spits out 1024 samples
      // but for 48khz, decoding 1024 samples spits out floor((48000 / 44100) * 1024) = 1114 samples
      //
      // decoded.getChannelData(0) at 48,000 = 1114 samples
      // decoded.getChannelData(0) at 44,100 = 1024 samples
      sampleRate: audioFileInfo.sampleRate,
      latencyHint: "balanced",
    });

    const gain = context.createGain();
    const workletBridge = await AudioWorkletNodeBridge.create(
      {
        context,
        inputChannelCount: audioFileInfo.numberOfChannels,
        outputChannelCount: audioFileInfo.numberOfChannels,
      },
      (node) => {
        const tail = middlewares ? middlewares(node) : node;
        tail.connect(gain);
        return gain;
      },
    );

    const chanCount = audioFileInfo.numberOfChannels;
    if (chanCount === 0) {
      throw new Error("Can't proceed. Header's channel count is zero");
    }

    const reader = new WaveReader(
      file,
      audioFileInfo,
      context,
      AudioCodecPipeline.BUFFER_SIZE,
    );
    const codecPipeline = new AudioCodecPipeline({
      pcmReader: reader,
      workletBridge,
    });

    let bridge: CodecWorkerBridgeBase<unknown>;
    switch (startingCodec) {
      case "mp3": {
        bridge = await Mp3CodecWorkerBridge.create(
          LameOptions.ok(
            audioFileInfo.sampleRate,
            audioFileInfo.numberOfChannels,
          ),
        );
        break;
      }
      case "opus": {
        bridge = await OpusCodecWorkerBridge.create(
          OpusOptions.ok(
            audioFileInfo.sampleRate,
            audioFileInfo.numberOfChannels,
          ),
        );
        break;
      }
      case "wav": {
        bridge = await WavCodecWorkerBridge.create(
          WavOptions.ok(
            audioFileInfo.sampleRate,
            audioFileInfo.numberOfChannels,
            audioFileInfo.bytesPerSample,
          ),
        );
        break;
      }
      case "flac": {
        bridge = await FlacCodecWorkerBridge.create(
          FlacOptions.ok(
            audioFileInfo.sampleRate,
            audioFileInfo.numberOfChannels,
            audioFileInfo.bytesPerSample,
          ),
        );
        break;
      }
    }
    await codecPipeline.setStartingCodecBridge(bridge);

    await workletBridge.prepare({
      channelCount: audioFileInfo.numberOfChannels,
      durationInSeconds: audioFileInfo.durationInSeconds,
      sampleRate: audioFileInfo.sampleRate,
    });

    return new CodecOrchestrator(reader, codecPipeline, gain, context);
  }

  #disposes: Array<() => void> = [];
  public readonly positionAsSeconds: ReactiveValue<number>;

  private constructor(
    pcmStream: PcmStream,
    codecPipeline: AudioCodecPipeline,
    gain: GainNode,
    context: AudioContext,
  ) {
    this.#pcmStream = pcmStream;
    this.#codecPipeline = codecPipeline;
    this.#gain = gain;
    this.#context = context;
    this.positionAsSeconds = new ReactiveValue<number>(0);
    this.#disposes.push(
      this.#codecPipeline.sub((e) => {
        switch (e.type) {
          case "position:report": {
            this.positionAsSeconds.value = e.positionAsSeconds;
            return;
          }
          case "signal:end": {
            void this.player.pause();
            return;
          }
        }
      }),
    );
  }

  public get sampleRate() {
    return this.#pcmStream.info.sampleRate;
  }

  public setVolume(volume: number) {
    if (!Number.isFinite(volume)) {
      throw new Error(`Volume must be a finite number, got ${volume}`);
    }
    this.#gain.gain.value = Math.max(0, volume);
  }

  public getVolume(): number {
    return this.#gain.gain.value;
  }

  public get pcmReader() {
    return this.#pcmStream;
  }

  public get durationInSeconds() {
    return this.#pcmStream.info.durationInSeconds;
  }

  public get numChannels() {
    return this.#pcmStream.info.numberOfChannels;
  }

  public readonly player = {
    _seeking: false,
    _playing: false,
    isPlaying() {
      return this._playing;
    },
    play: async () => {
      if (this.player._seeking) return;
      this.player._playing = true;
      await this.#codecPipeline.play();
      this.#bus.pub({ type: "playing" });
    },
    pause: async () => {
      if (this.player._seeking) return;
      this.player._playing = false;
      await this.#codecPipeline.pause();
      this.#bus.pub({ type: "paused" });
    },
    stop: async () => {
      if (this.player._seeking) return;
      this.player._playing = false;
      await this.#codecPipeline.stop();
      this.#bus.pub({ type: "stopped" });
    },
    seekToSeconds: async (seconds: number): Promise<void> => {
      if (this.player._seeking) return;
      this.player._seeking = true;
      const wasPlaying = this.player._playing;
      try {
        await this.#codecPipeline.pause();
        await this.#codecPipeline.seek(seconds);
        const playPromise = wasPlaying ? this.#codecPipeline.play() : null;
        this.#bus.pub({ type: "sought" });
        await playPromise;
      } finally {
        this.player._seeking = false;
      }
    },
  };

  public readonly codec = {
    getCurrentCodecBridge: () => {
      return this.#codecPipeline.getCurrentCodecBridge();
    },
    changeCodec: async (
      newCodec: CodecWorkerBridgeBase<unknown>,
    ): Promise<void> => {
      if (!this.player._playing) {
        await this.#codecPipeline.changeCodecBridgeImmediate(newCodec);
        return;
      }

      const fullTransitionedPromise = this.#codecPipeline.bus.waitFor(
        (e) => e.type === "codec-switched",
      );
      await this.#codecPipeline.changeCodecBridgeGradual(newCodec);

      await fullTransitionedPromise;
    },
    currentSettings: () => {
      return this.#codecPipeline.currentSettings;
    },
  };

  public async dispose(): Promise<void> {
    await this.#codecPipeline.dispose();
    await this.#context.close();
  }

  public sub(callback: (e: OrchestratorEvent) => void): Dispose {
    const d = this.#bus.sub(callback);
    return d;
  }
}
