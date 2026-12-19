export type DecodedAudioKey = { session: string; file: string };

export const HEADER_INDEX = -1;

export abstract class DecodedAudioStore {
  abstract put(
    key: DecodedAudioKey,
    index: number,
    bytes: Uint8Array,
  ): Promise<void>;

  abstract getRange(
    key: DecodedAudioKey,
    first: number,
    last: number,
  ): Promise<Uint8Array[]>;

  abstract deleteSessionsExcept(alive: ReadonlySet<string>): Promise<void>;
}

const DB_NAME = "variation";
const DB_VERSION = 1;
const STORE_NAME = "decoded-audio-file";

export class IndexedDBDecodedAudioStore extends DecodedAudioStore {
  private static _opening: Promise<IndexedDBDecodedAudioStore> | null = null;

  public static open(): Promise<IndexedDBDecodedAudioStore> {
    IndexedDBDecodedAudioStore._opening ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        request.result.createObjectStore(STORE_NAME);
      };
      request.onsuccess = () =>
        resolve(new IndexedDBDecodedAudioStore(request.result));
      request.onerror = () => {
        IndexedDBDecodedAudioStore._opening = null;
        reject(request.error);
      };
    });
    return IndexedDBDecodedAudioStore._opening;
  }

  private constructor(private readonly _db: IDBDatabase) {
    super();
  }

  public put(key: DecodedAudioKey, index: number, bytes: Uint8Array) {
    return this._run("readwrite", (store) =>
      store.put(bytes, [key.session, key.file, index]),
    ).then(() => undefined);
  }

  public async getRange(key: DecodedAudioKey, first: number, last: number) {
    const found = await this._run("readonly", (store) =>
      store.getAll(
        IDBKeyRange.bound(
          [key.session, key.file, first],
          [key.session, key.file, last],
        ),
      ),
    );
    const chunks = found as Uint8Array[];
    if (chunks.length !== last - first + 1) {
      throw new Error(
        `Decoded audio is missing chunks ${first}..${last} for ${key.file}`,
      );
    }
    return chunks;
  }

  public async deleteSessionsExcept(alive: ReadonlySet<string>) {
    const keys = (await this._run("readonly", (store) =>
      store.getAllKeys(),
    )) as [string, string, number][];
    const stale = new Set(
      keys.map(([session]) => session).filter((s) => !alive.has(s)),
    );
    for (const session of stale) {
      await this._run("readwrite", (store) =>
        store.delete(IDBKeyRange.bound([session], [session, []])),
      );
    }
  }

  private _run<T>(
    mode: IDBTransactionMode,
    act: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = this._db.transaction(STORE_NAME, mode);
      const request = act(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }
}
