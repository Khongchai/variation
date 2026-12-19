import type { RealtimeAudioBuffer } from "../../circular-buffer/realtime-audio-buffer";

/**
 * Window event fired whenever any of the three AudioBuffer pointers
 * (read / write / request) moves. Only wired up when debugging is enabled.
 */
export const AUDIO_BUFFER_POINTER_EVENT = "audiobuffer:pointers";

export type AudioBufferPointerDetail = {
  readOffset: number;
  writeOffset: number;
  requestOffset: number;
  /** Per-channel circular buffer size, in samples. One full ring turn. */
  bufferSize: number;
  /** Samples per chunk — the spacing of the moving, numbered tick grid. */
  chunkSize: number;
};

/**
 * Debug flag. Enabled at build time via `NEXT_PUBLIC_AUDIO_BUFFER_DEBUG=1`,
 * or at runtime via `localStorage.audioBufferDebug = "1"` (no rebuild needed).
 */
export function isAudioBufferDebugEnabled(): boolean {
  const d = process.env.NEXT_PUBLIC_AUDIO_BUFFER_DEBUG;
  return d === "true";
}

/**
 * Wraps an {@link RealtimeAudioBuffer} in a transparent Proxy that emits a DOM
 * CustomEvent on `window` every time one of the three pointers is written.
 *
 * The returned value is behaviourally identical to the original buffer — all
 * reads and method calls flow through unchanged; we only tap the pointer writes.
 */
export function withPointerDebugProxy<T extends RealtimeAudioBuffer>(
  buffer: T,
  bufferSize: number,
  chunkSize: number,
): T {
  // Nothing to dispatch to outside the browser (e.g. SSR / tests).
  if (typeof window === "undefined") return buffer;

  const emit = () => {
    const [readOffset, writeOffset, requestOffset] = buffer.positions;
    window.dispatchEvent(
      new CustomEvent<AudioBufferPointerDetail>(AUDIO_BUFFER_POINTER_EVENT, {
        detail: {
          readOffset,
          writeOffset,
          requestOffset,
          bufferSize,
          chunkSize,
        },
      }),
    );
  };

  return new Proxy(buffer, {
    get(target, prop) {
      const value = Reflect.get(target, prop, target);
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        const result = value.apply(target, args);
        emit();
        if (result instanceof Promise) result.then(emit, emit);
        return result;
      };
    },
  });
}
