/* eslint-disable @typescript-eslint/no-explicit-any */
import { audioUtils } from "@/lib/audio-utils";
import { RealtimeAudioBuffer } from "@/lib/circular-buffer/realtime-audio-buffer";
import { Queue } from "@/lib/queue";
import { SimpleEventBus } from "@/lib/simple-event-bus";
import { PcmStream } from "@/lib/wave/reader/type";
import { AudioWorkletNodeBridge } from "../native-to-webview-audio/bridge";
import { CHUNK_SIZE_IN_SAMPLES } from "../native-to-webview-audio/worker/config";
import { PlaybackToMainThreadEvents } from "../native-to-webview-audio/worker/protocol.type";
import {
  isAudioBufferDebugEnabled,
  withPointerDebugProxy,
} from "./audio-buffer-debug";
import {
  BridgeBuffer,
  BridgeBufferSwitcherEvent,
  CrossFadeBridgeBufferSwitcher,
} from "./bridge-buffer";
import { CodecWorkerBridgeBase } from "./codec-worker-base";
import { SincResampler } from "./resampler";

export class AudioCodecPipeline {
  #workletBridge: AudioWorkletNodeBridge;
  #bridgeBuffers?: CrossFadeBridgeBufferSwitcher;

  #queue = new Queue();

  public readonly bus: SimpleEventBus<
    PlaybackToMainThreadEvents | BridgeBufferSwitcherEvent
  > = new SimpleEventBus();

  #disposes: Array<() => void> = [];

  #pcmStream: PcmStream;

  // bufferSize needs to be larger than minDistance * 2 (with some padding to accomodate for the rapid audio head forwarding).
  // if it's minDistance * 2, this can happen with CHUNK_SIZE_IN_SAMPLES * 10 and minDistance = CHUNK_SIZE_IN_SAMPLES * 5
  // follwoing example is 1-indexed
  public static readonly BUFFER_SIZE = CHUNK_SIZE_IN_SAMPLES * 50;
  public static readonly BUFFER_MIN_DISTANCE = CHUNK_SIZE_IN_SAMPLES * 5;

  public constructor({
    workletBridge,
    pcmReader,
  }: {
    workletBridge: AudioWorkletNodeBridge;
    pcmReader: PcmStream;
  }) {
    this.#pcmStream = pcmReader;
    this.#workletBridge = workletBridge;
    this.#workletBridge.onNextChunkRequested(this.#readChunk.bind(this));
    this.#disposes.push(this.#workletBridge.sub(this.bus.pub.bind(this.bus)));
  }

  #readChunk(chunkIndex: number) {
    if (!this.#bridgeBuffers) {
      console.error("Bridge buffer not exist when onNextChunkRequested called");
      return [];
    }
    const offset = chunkIndex * CHUNK_SIZE_IN_SAMPLES;
    const read = this.#bridgeBuffers.readChunk(offset);
    return [read];
  }

  public getCurrentCodecBridge() {
    return this.#bridgeBuffers?.current?.codecBridge;
  }

  /**
   * Replace the current codec with the new one gradually.
   */
  public async changeCodecBridgeGradual(
    newBridge: CodecWorkerBridgeBase<unknown>,
  ) {
    await this.#queue.add("changeCodecBridgeGradual", async () => {
      if (!this.#bridgeBuffers) {
        console.error("We don't even have the default codec yet.");
        return;
      }
      if (this.#bridgeBuffers.next) {
        await this.#bridgeBuffers.next.dispose();
      }

      const newBuffer = await this.#createNewAudioBuffer(
        newBridge,
        // if we don't set the next buffer's first offset to this,
        // the first chunk after transition will sound scrambled because the new buffer
        // will make a request for the first chunk of the piece not at the current playhead!
        this.#bridgeBuffers.current.buffer.readOffset,
      );

      this.#bridgeBuffers.next = new BridgeBuffer(newBridge, newBuffer);
    });
  }

  /**
   * Replace the current codec with the new one immediately.
   *
   * Audible clicks will be heard at the seam.
   */
  public async changeCodecBridgeImmediate(
    codecBridge: CodecWorkerBridgeBase<unknown>,
  ) {
    if (!this.#bridgeBuffers) {
      console.error("We don't even have the default codec yet.");
      return;
    }

    const currentOffset = this.#bridgeBuffers.current.buffer.readOffset;
    if (this.#bridgeBuffers.current) {
      await this.#bridgeBuffers.current.dispose();
    }

    if (this.#bridgeBuffers.next) {
      await this.#bridgeBuffers.next.dispose();
    }

    const buffer = await this.#createNewAudioBuffer(codecBridge, currentOffset);
    this.#bridgeBuffers.current = new BridgeBuffer(codecBridge, buffer);

    // Seek to the exact same position to clear audio thread's buffer before playing.
    const seconds = await this.#workletBridge.getCurrentPositionAsSeconds();
    await this.#workletBridge.seek(seconds);
  }

  public async setStartingCodecBridge(
    codecBridge: CodecWorkerBridgeBase<unknown>,
  ) {
    if (this.#bridgeBuffers) {
      console.warn(
        "Strating codec bridge already set.Use transitionCodecBridge instead",
      );
      return;
    }

    const buffer = await this.#createNewAudioBuffer(codecBridge, 0);

    this.#bridgeBuffers = new CrossFadeBridgeBufferSwitcher(
      new BridgeBuffer(codecBridge, buffer),
    );

    this.#disposes.push(this.#bridgeBuffers.sub(this.bus.pub.bind(this.bus)));
  }

  async #createNewAudioBuffer(
    bridge: CodecWorkerBridgeBase<unknown>,
    offset: number,
  ) {
    // create and close immediately. We only need this for audio decoding
    const buffer = await this.#instantiateAudioBuffer(
      this.#pcmStream,
      bridge,
      offset,
    );
    return buffer;
  }

  async #instantiateAudioBuffer(
    reader: PcmStream,
    bridge: CodecWorkerBridgeBase<unknown>,
    startingSampleOffset: number,
  ): Promise<RealtimeAudioBuffer> {
    const toCodecRate = SincResampler.create(
      this.#pcmStream.info.sampleRate,
      bridge.sampleRate,
      reader.info.numberOfChannels,
    );
    const toFileRate = SincResampler.create(
      bridge.sampleRate,
      this.#pcmStream.info.sampleRate,
      reader.info.numberOfChannels,
    );
    let expectedFrom = -1;

    const readSamples = async (
      from: number,
      to: number,
    ): Promise<Float32Array[] | null> => {
      let pcmBefore = await this.#pcmStream.readPcmData(from, to);
      if (pcmBefore == null) {
        return null;
      }

      // seek just happened
      if (from !== expectedFrom) {
        toCodecRate.reset();
        toFileRate.reset();
      }
      expectedFrom = to;

      if (bridge.resamplingRequired) {
        pcmBefore = toCodecRate.process(pcmBefore);
      }

      const dataAfter = await bridge.encodeDecode(pcmBefore);
      if (!bridge.resamplingRequired) {
        return dataAfter;
      }

      return toFileRate.process(dataAfter);
    };

    let newBuffer = new RealtimeAudioBuffer(
      AudioCodecPipeline.BUFFER_SIZE,
      reader.info.numberOfChannels,
      AudioCodecPipeline.BUFFER_MIN_DISTANCE,
      readSamples,
    );
    if (isAudioBufferDebugEnabled()) {
      newBuffer = withPointerDebugProxy(
        newBuffer,
        AudioCodecPipeline.BUFFER_SIZE,
        CHUNK_SIZE_IN_SAMPLES,
      );
    }
    newBuffer.reset(startingSampleOffset);

    const prom = newBuffer.waitFor((e) => {
      return e.type === "buffer-filled";
    });
    newBuffer.maybeRequestNext();
    await prom;

    return newBuffer;
  }

  public async dispose(): Promise<void> {
    await this.#queue.add("dispose", async () => {
      await this.#bridgeBuffers?.dispose();
      await this.#workletBridge.stop();
      this.#disposes.forEach((x) => x());
    });
  }

  public sub(listener: (e: PlaybackToMainThreadEvents) => void): () => void {
    return this.#workletBridge.sub(listener);
  }

  public async play() {
    await this.#queue.add("play", async () => {
      await this.#workletBridge.play();
    });
  }

  public async pause() {
    await this.#queue.add("pause", async () => {
      await this.#workletBridge.pause();
    });
  }

  public async stop() {
    await this.#queue.add("stop", async () => {
      await this.#workletBridge.stop();
    });
  }

  public async seek(seconds: number) {
    await this.#queue.add("seek", async () => {
      if (!this.#bridgeBuffers) {
        console.error("Codec bridge not defined here.");
        return;
      }

      if (this.#bridgeBuffers?.next) {
        await this.#bridgeBuffers.discardNext();
      }

      const { codecBridge, buffer } = this.#bridgeBuffers.current;

      // reset codec first
      await codecBridge.reset();

      // move sample pointer to
      const sampleIndex = audioUtils.secondToSample(
        seconds,
        this.#pcmStream.info.sampleRate,
      );
      buffer?.reset(sampleIndex);

      // wait until chunk is filled.
      // this prepares the buffer and get it ready.
      if (buffer) {
        const prom = buffer.waitFor((e) => e.type === "buffer-filled");
        void buffer.maybeRequestNext();
        await prom;
      }

      // seek to position
      await this.#workletBridge.seek(seconds);
    });
  }

  public get currentSettings() {
    return this.#bridgeBuffers?.current.codecBridge.currentSettings();
  }
}
