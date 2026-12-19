export type DecodedAudioKey = { session: string; file: string };

const ROOT_DIRECTORY = "decoded-audio";
const EXTENSION = ".wav";
const DOWNLOADS_DIRECTORY = "downloads";
const EXPORTS_DIRECTORY = "exports";

export class DecodedAudioStore {
  readonly #root: FileSystemDirectoryHandle;
  static #opening: Promise<DecodedAudioStore> | null = null;

  public static open(): Promise<DecodedAudioStore> {
    DecodedAudioStore.#opening ??= navigator.storage
      .getDirectory()
      .then((root) => root.getDirectoryHandle(ROOT_DIRECTORY, { create: true }))
      .then((root) => new DecodedAudioStore(root))
      .catch((error) => {
        DecodedAudioStore.#opening = null;
        throw error;
      });
    return DecodedAudioStore.#opening;
  }

  private constructor(root: FileSystemDirectoryHandle) {
    this.#root = root;
  }

  public async handleOf(
    key: DecodedAudioKey,
    create = false,
  ): Promise<FileSystemFileHandle> {
    const session = await this.#root.getDirectoryHandle(key.session, {
      create,
    });
    return session.getFileHandle(key.file + EXTENSION, { create });
  }

  public async downloadHandleOf(
    session: string,
    name: string,
    create = false,
  ): Promise<FileSystemFileHandle> {
    const sessionDirectory = await this.#root.getDirectoryHandle(session, {
      create,
    });
    const downloads = await sessionDirectory.getDirectoryHandle(
      DOWNLOADS_DIRECTORY,
      { create },
    );
    return downloads.getFileHandle(name, { create });
  }

  public async freshExportsDirectoryOf(
    session: string,
  ): Promise<FileSystemDirectoryHandle> {
    const sessionDirectory = await this.#root.getDirectoryHandle(session, {
      create: true,
    });
    await sessionDirectory
      .removeEntry(EXPORTS_DIRECTORY, { recursive: true })
      .catch(() => {});
    return sessionDirectory.getDirectoryHandle(EXPORTS_DIRECTORY, {
      create: true,
    });
  }

  public async fileOf(key: DecodedAudioKey): Promise<File> {
    return (await this.handleOf(key)).getFile();
  }

  public async remove(key: DecodedAudioKey) {
    const session = await this.#root.getDirectoryHandle(key.session);
    await session.removeEntry(key.file + EXTENSION);
  }

  public async deleteSessionsExcept(alive: ReadonlySet<string>) {
    const stale: string[] = [];
    for await (const session of this.#root.keys()) {
      if (!alive.has(session)) stale.push(session);
    }
    for (const session of stale) {
      await this.#root.removeEntry(session, { recursive: true });
    }
  }
}
