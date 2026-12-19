import { CircularBuffer } from "./CircularBuffer";
import {
  CHUNK_SIZE_IN_BLOCK,
  CIRCULAR_BUFFER_SIZE_IN_CHUNKS,
  POSITION_REPORTS_PER_SECOND,
  WEB_AUDIO_BLOCK_SIZE,
} from "./config";
import { Lock } from "./Lock";
import type {
  MainThreadToPlaybackEvents,
  PlaybackWorkletPort,
  WithRequestId,
} from "./protocol.type";
import { utils } from "./utils";

type AudioWorkletProcessorType = "playback";

declare global {
  class AudioWorkletProcessor<T extends AudioWorkletProcessorType> {
    port: T extends "playback" ? PlaybackWorkletPort : unknown;
    process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
  }

  function registerProcessor<T extends AudioWorkletProcessorType>(
    name: T,
    processorCtor: new () => AudioWorkletProcessor<T>,
  ): void;
}

// possible performance optimization.
// https://emscripten.org/docs/api_reference/wasm_audio_worklets.html
class PlaybackWorklet extends AudioWorkletProcessor<"playback"> {
  // This can be lazily loaded with dynamic configurations via `request:prepare` if needed.
  #buffer!: CircularBuffer;
  #seekLock = new Lock();
  #isClosed = false;
  #pendingChunk: number = -1;
  #sampleRate!: number;

  /**
   * Playback state is represented as a value between 0 and 1.
   * 0.5 is half the linear half volume.
   * This variable is meant to allow easier control of edge fading when pausing / playing.
   */
  #playbackState = 0;

  readonly #playbackDeltaFract = 0.07;

  #playbackVolumeDelta = this.#playbackDeltaFract;

  /**
   * For keeping track of which chunk to request to main.
   */
  #currentChunk = -1;
  #currentFrame = 0;
  #currentSecond = 0;
  /**
   * Audio duration in seconds.
   */
  #durationSeconds = 0;
  #durationFramesFloored = 0;

  #pendingSeekRequestIds: string[] = [];

  public constructor() {
    super();

    this.port.onmessage = this.#handleMessage.bind(this);
  }

  async #handleMessage(e: { data: WithRequestId<MainThreadToPlaybackEvents> }) {
    const __requestId = e.data.__requestId;
    switch (e.data.type) {
      case "request:pause": {
        this.#playbackVolumeDelta = -this.#playbackDeltaFract;
        this.port.postMessage({
          type: "response:paused",
          __requestId,
        });
        return;
      }

      case "request:play": {
        this.#playbackVolumeDelta = this.#playbackDeltaFract;
        // only allow fading (resetting to 0.000...1) if playback state stops
        // transitioning. There is an edge case where more than one play requests hit this
        // state twice -- in such synchronous case, the lines below are completely idempotent.
        if (this.#playbackState === 0) {
          this.#playbackState = this.#currentFrame === 0 ? 1 : 0.000001;
        }
        this.port.postMessage({
          type: "response:played",
          __requestId,
        });
        return;
      }

      case "request:position": {
        this.port.postMessage({
          type: "response:position",
          positionAsSeconds: this.#currentSecond,
          __requestId,
        });
        return;
      }

      case "request:prepare": {
        this.#isClosed = false;
        this.#playbackState = 0;
        this.#durationSeconds = e.data.duration;
        this.#sampleRate = e.data.sampleRate;
        this.#durationFramesFloored = Math.floor(
          utils.secondToFrame(
            e.data.duration,
            this.#sampleRate,
            WEB_AUDIO_BLOCK_SIZE,
          ),
        );
        this.#buffer = new CircularBuffer({
          chunkSize: CHUNK_SIZE_IN_BLOCK,
          circularBufferSizeInChunks: CIRCULAR_BUFFER_SIZE_IN_CHUNKS,
          channelCount: e.data.channelCount,
          hopSize: WEB_AUDIO_BLOCK_SIZE,
        });
        this.port.postMessage({
          type: "response:prepared",
          __requestId,
        });
        this.#maybeRequestMore();
        return;
      }

      case "request:seek": {
        if (this.#sampleRate == null) {
          throw new Error("Sample rate missing");
        }
        this.#currentSecond = Math.min(this.#durationSeconds, e.data.seconds);
        this.#currentFrame = utils.secondToFrame(
          this.#currentSecond,
          this.#sampleRate,
          WEB_AUDIO_BLOCK_SIZE,
        );
        const chunkToRequest = Math.floor(
          this.#currentFrame / CHUNK_SIZE_IN_BLOCK,
        );
        // requesting with this chunkToRequest here has some dangers, as maybeRequestMore will request chunkToRequest + 1:
        // depending on where we are, we might be at the end of the current chunk, or start of current chunk,
        // the difference will be the gap before the next chunk is audible.
        // A better solution is to request 3 consecutive chunks, n-1, n, and n+1 chunk. However,
        // this will introduce a new mechanism in the protocol a bit and seeing that it only affect
        // seeking, I won't bother.
        this.#currentChunk = chunkToRequest;
        this.#buffer.setWritePointer(this.#currentFrame);
        this.#pendingSeekRequestIds.push(__requestId);
        this.#seekLock.lock();
        this.#reportPosition(true);
        this.#buffer.fillBuffers(0);
        this.#maybeRequestMore(true); // should result in a request:nextChunk, otherwise this is a deadlock.
        return;
      }

      case "request:stop": {
        this.#isClosed = true;
        this.#playbackState = 0;
        this.#currentChunk = -1;
        this.#currentFrame = 0;
        this.#currentSecond = 0;
        this.#pendingChunk = -1;
        this.#buffer.clear();
        this.port.postMessage({
          type: "response:stopped",
          __requestId,
        });
        return;
      }

      case "response:nextChunk": {
        if (this.#pendingChunk !== e.data.chunkIndex) {
          console.warn(
            `Received chunk ${e.data.chunkIndex} but was expecting ${this.#pendingChunk}`,
          );
          return;
        }
        this.#currentChunk = e.data.chunkIndex;

        // assume only one input for now.
        const firstInput = e.data.chunks[0];

        this.#buffer.receive(firstInput);

        if (this.#seekLock.isLocked) {
          this.#seekLock.unlock();
          if (!this.#seekLock.isLocked) {
            const seekIds = this.#pendingSeekRequestIds;
            this.#pendingSeekRequestIds = [];
            for (const seekRequestId of seekIds) {
              this.port.postMessage({
                type: "response:seeked",
                __requestId: seekRequestId,
              });
            }
          }
        }

        return;
      }
    }
  }

  public override process(
    _inputs: Float32Array[][],
    outputs: Float32Array[][],
  ): boolean {
    // not started yet or has been stopped
    if (this.#isClosed) {
      return true;
    }

    if (this.#currentChunk > (this.#pendingChunk ?? 0)) {
      return true;
    }

    if (this.#playbackState === 0 || this.#seekLock.isLocked) {
      return true;
    }

    if (this.#hasReachedEnd()) {
      this.#playbackState = 0;
      this.#signalEnd();
      return true;
    }

    const peeked = this.#buffer.peek(this.#currentFrame);

    // fast path -- playing normally
    if (this.#playbackState === 1) {
      for (let channel = 0; channel < outputs[0].length; channel++) {
        outputs[0][channel].set(peeked[channel]);
      }
    } else {
      // otherwise we're either fading to pause or fading to play
      for (let channel = 0; channel < outputs[0].length; channel++) {
        for (let sample = 0; sample < peeked[channel].length; sample++) {
          outputs[0][channel][sample] =
            peeked[channel][sample] * this.#playbackState;
        }
      }
    }

    this.#playbackState = Math.max(
      0,
      Math.min(1, this.#playbackState + this.#playbackVolumeDelta),
    );

    this.#forwardPosition();
    this.#reportPosition();
    this.#maybeRequestMore();

    return true;
  }

  #hasReachedEnd() {
    const endedForReal =
      this.#currentFrame >= this.#durationFramesFloored ||
      this.#currentSecond >= this.#durationSeconds;
    return endedForReal;
  }

  #forwardPosition() {
    this.#currentFrame++;
    this.#currentSecond = utils.frameToSecond(
      this.#currentFrame,
      this.#sampleRate,
      WEB_AUDIO_BLOCK_SIZE,
    );
  }

  #reportTick = 0;
  #reportPosition(forced = false) {
    if (forced) {
      this.port.postMessage({
        type: "position:report",
        positionAsSeconds: this.#currentSecond,
        __requestId: "",
      });
    } else {
      if (this.#reportTick > 0) {
        this.#reportTick--;
        return;
      }

      this.port.postMessage({
        type: "position:report",
        positionAsSeconds: this.#currentSecond,
        __requestId: "",
      });
      this.#reportTick = Math.max(
        1,
        Math.round(
          this.#sampleRate /
            (WEB_AUDIO_BLOCK_SIZE * POSITION_REPORTS_PER_SECOND),
        ),
      );
    }
  }

  #signalEnd() {
    this.port.postMessage({
      type: "signal:end",
      __requestId: "",
    });
  }

  #maybeRequestMore(forced?: boolean) {
    if (
      // We can force this to request more chunks if needed. For example, after seeking.
      !forced &&
      // IF we already have a pending chunk, no need to request again.
      (this.#pendingChunk > this.#currentChunk ||
        // If the buffer is not about to overtake the write pointer, no need to request.
        !this.#buffer.readAboutToOvertakeWrite(this.#currentFrame))
    ) {
      return;
    }
    const nextPending = this.#currentChunk + 1;
    if (
      nextPending >
      Math.floor(this.#durationFramesFloored / CHUNK_SIZE_IN_BLOCK)
    ) {
      return;
    }
    this.port.postMessage({
      type: "request:nextChunk",
      chunkIndex: nextPending,
      __requestId: "",
    });
    this.#pendingChunk = nextPending;
  }
}

registerProcessor("playback", PlaybackWorklet);
