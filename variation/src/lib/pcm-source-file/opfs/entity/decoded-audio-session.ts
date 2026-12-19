import { DecodedAudioStore } from "../store/decoded-audio-store";

const LOCK_PREFIX = "variation-decoded-audio-session:";

/**
 * A "session" represent an opened tab. We clear data on tab open, so with tab A and B alive,
 * opening tab C must not clear the OPFS data of tab A and B.
 */
export class DecodedAudioSession {
  static #claimed: Promise<string> | null = null;

  public static claim(): Promise<string> {
    DecodedAudioSession.#claimed ??= new Promise((resolve) => {
      const id = crypto.randomUUID();
      // when lock is granted, resolve the promise to signal that the tab has successfully
      // claimed a session and can then use the associated id as a part of the OPFS path.
      const grantedCallback = () => {
        resolve(id);
        return new Promise<never>(() => {});
      };
      void navigator.locks.request(LOCK_PREFIX + id, grantedCallback);
    });
    return DecodedAudioSession.#claimed;
  }

  public static async sweepAbandoned(store: DecodedAudioStore) {
    await DecodedAudioSession.claim();

    const { held = [] } = await navigator.locks.query();
    const alive = new Set(
      held
        .map((lock) => lock.name ?? "")
        .filter((name) => name.startsWith(LOCK_PREFIX))
        .map((name) => name.slice(LOCK_PREFIX.length)),
    );
    await store.deleteSessionsExcept(alive);
  }
}
