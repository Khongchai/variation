/* eslint-disable @typescript-eslint/no-explicit-any */
import { MessageWaiter } from "@/lib/message-waiter";
import { Dispose, SimpleEventBus } from "@/lib/simple-event-bus";
import { Port } from "@/lib/types";
import {
  MainThreadToPlaybackEvents,
  PlaybackToMainThreadEvents,
} from "./worker/protocol.type";

type PlaybackPort = Port<
  MainThreadToPlaybackEvents,
  PlaybackToMainThreadEvents
>;

type WorkletNode = { port: PlaybackPort } & Omit<AudioWorkletNode, "port">;

export class AudioWorkletNodeBridge {
  #audioWorkletNode: WorkletNode;
  /**
   * A factory constructor that connects audio context `context` to the worklet node
   * and return back this bridge class.
   */
  public static async create(
    {
      context,
      inputChannelCount,
      outputChannelCount,
    }: {
      context: AudioContext;
      inputChannelCount: number;
      outputChannelCount: number;
    },
    middlewares?: (context: AudioNode) => AudioNode,
  ): Promise<AudioWorkletNodeBridge> {
    // add worklet and prepare it
    await context.audioWorklet.addModule("./playback-worklet.js");

    const workletNode = new AudioWorkletNode(context, "playback", {
      numberOfInputs: 1,
      channelCount: inputChannelCount,
      numberOfOutputs: 1,
      outputChannelCount: [outputChannelCount],
    }) as {
      port: PlaybackPort;
    } & Omit<AudioWorkletNode, "port">;

    const pipeline = middlewares ? middlewares(workletNode) : workletNode;
    pipeline.connect(context.destination);

    const bridge = new AudioWorkletNodeBridge(workletNode);
    return bridge;
  }
  #simpleEventBus = new SimpleEventBus<PlaybackToMainThreadEvents>();

  #ready = false;

  #requestNextChunk?: (chunkIndex: number) => Float32Array[][];

  readonly #waiter: MessageWaiter;

  private constructor(audioWorkletNode: WorkletNode) {
    // NOTE: a MessagePort only delivers to addEventListener listeners (which
    // is what MessageWaiter uses) once the port has started; assigning
    // onmessage below is what implicitly starts it.
    this.#audioWorkletNode = audioWorkletNode;
    this.#waiter = new MessageWaiter(
      this.#audioWorkletNode.port,
      "playback",
      0,
    );
    this.#audioWorkletNode.port.onmessage = async (e) => {
      const d = e.data;
      switch (d.type) {
        case "request:nextChunk": {
          if (!this.#requestNextChunk) {
            console.error("_requestNextChunk is undefined");
            break;
          }
          const result = this.#requestNextChunk?.(d.chunkIndex);
          this.#audioWorkletNode.port.postMessage({
            type: "response:nextChunk",
            chunkIndex: d.chunkIndex,
            chunks: result,
          });
          break;
        }
      }

      this.#simpleEventBus.pub(d);
    };
  }

  public async prepare({
    channelCount,
    durationInSeconds,
    sampleRate,
  }: {
    durationInSeconds: number;
    sampleRate: number;
    channelCount: number;
  }): Promise<void> {
    await this.#request({
      type: "request:prepare",
      duration: durationInSeconds,
      sampleRate,
      channelCount,
    });
    this.#ready = true;
  }

  public onNextChunkRequested(
    callback: ((chunkIndex: number) => Float32Array[][]) | undefined,
  ) {
    this.#requestNextChunk = callback;
  }

  public async getCurrentPositionAsSeconds(): Promise<number> {
    if (!this.#ready) {
      throw new Error("Not ready");
    }
    const result = await this.#request({ type: "request:position" });
    if (result.type !== "response:position") {
      throw new Error(`Expected response:position, got ${result.type}`);
    }
    return result.positionAsSeconds;
  }

  public async seek(seconds: number): Promise<void> {
    if (!this.#ready) {
      throw new Error("Not ready");
    }
    await this.#request({ type: "request:seek", seconds });
  }

  public async play(): Promise<void> {
    if (!this.#ready) {
      throw new Error("Not ready");
    }
    await this.#request({ type: "request:play" });
  }

  public async pause(): Promise<void> {
    if (!this.#ready) {
      throw new Error("Not ready");
    }
    await this.#request({ type: "request:pause" });
  }

  public async stop(): Promise<void> {
    await this.#request({ type: "request:stop" });
    this.#ready = false;
    this.#audioWorkletNode.port.onmessage = null;
    this.#waiter.dispose();
  }

  #request(
    message: MainThreadToPlaybackEvents,
  ): Promise<PlaybackToMainThreadEvents> {
    return this.#waiter.sendAndWait(
      message,
    ) as Promise<PlaybackToMainThreadEvents>;
  }

  public sub(e: (e: PlaybackToMainThreadEvents) => void): Dispose {
    return this.#simpleEventBus.sub(e);
  }
}
