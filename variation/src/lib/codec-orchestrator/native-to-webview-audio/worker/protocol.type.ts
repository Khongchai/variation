/* eslint-disable @typescript-eslint/no-explicit-any */
export type WithRequestId<T extends Record<string, unknown>> = {
  __requestId: string;
} & T;

export type PlaybackToMainThreadEvents =
  | {
      type: "request:nextChunk";
      chunkIndex: number;
    }
  | {
      // current position.
      // this may be buffered so to get most up to date value,
      // make an explicit request.
      type: "position:report";
      positionAsSeconds: number;
    }
  | {
      type: "signal:end";
    }
  | {
      type: "response:paused";
    }
  | {
      type: "response:prepared";
    }
  | {
      type: "response:stopped";
    }
  | {
      type: "response:played";
    }
  | {
      type: "response:seeked";
    }
  | {
      type: "response:position";
      positionAsSeconds: number;
    };

export type MainThreadToPlaybackEvents =
  | {
      type: "response:nextChunk";
      chunks: Float32Array[][];
      chunkIndex: number;
    }
  | {
      type: "request:pause";
    }
  | {
      /**
       * By default, should also pauses the playback.
       */
      type: "request:stop";
    }
  | {
      type: "request:play";
    }
  | {
      type: "request:seek";
      seconds: number;
    }
  | {
      type: "request:prepare";
      sampleRate: number;
      channelCount: number;
      /**
       * Duration of the audio in seconds.
       */
      duration: number;
    }
  | {
      type: "request:position";
    };

export type PlaybackWorkletPort = {
  postMessage(
    message: WithRequestId<PlaybackToMainThreadEvents>,
    transfer?: any[],
  ): void;
  onmessage: (e: { data: WithRequestId<MainThreadToPlaybackEvents> }) => any;
};
