const READ_BYTES = 256 * 1024;
const PAGE_HEADER_BYTES = 27;
const HEADER_TYPE_OFFSET = 5;
const GRANULE_OFFSET = 6;
const SERIAL_OFFSET = 14;
const SEGMENT_COUNT_OFFSET = 26;
const CONTINUED_PACKET_FLAG = 0x01;
const END_OF_STREAM_FLAG = 0x04;
const LACING_CONTINUES = 255;

export type OggPacket = {
  data: Uint8Array;
  granule: number;
  lastPage: boolean;
};

type OggPage = {
  continuesPacket: boolean;
  lastPage: boolean;
  granule: number;
  lacing: Uint8Array;
  body: Uint8Array;
};

export class OggPacketReader {
  readonly #file: File;
  readonly #onRead?: (bytesRead: number) => void;
  #buffer: Uint8Array = new Uint8Array(0);
  #fileOffset = 0;
  #serial: number | null = null;
  #partial: Uint8Array[] = [];
  #ready: OggPacket[] = [];

  public constructor(file: File, onRead?: (bytesRead: number) => void) {
    this.#file = file;
    this.#onRead = onRead;
  }

  public async next(): Promise<OggPacket | null> {
    while (this.#ready.length === 0) {
      const page = await this.#nextPage();
      if (!page) return null;
      this.#collectPackets(page);
    }
    return this.#ready.shift() ?? null;
  }

  async #nextPage(): Promise<OggPage | null> {
    while (true) {
      if (!(await this.#fill(PAGE_HEADER_BYTES))) return null;
      if (!OggPacketReader.#startsWithCapture(this.#buffer)) {
        throw new Error("Ogg page is missing its OggS capture pattern");
      }
      const segments = this.#buffer[SEGMENT_COUNT_OFFSET];
      if (!(await this.#fill(PAGE_HEADER_BYTES + segments))) return null;
      const lacing = this.#buffer.slice(
        PAGE_HEADER_BYTES,
        PAGE_HEADER_BYTES + segments,
      );
      const bodyStart = PAGE_HEADER_BYTES + segments;
      const bodyLength = lacing.reduce((sum, size) => sum + size, 0);
      if (!(await this.#fill(bodyStart + bodyLength))) return null;
      const view = new DataView(
        this.#buffer.buffer,
        this.#buffer.byteOffset,
        this.#buffer.byteLength,
      );
      const serial = view.getUint32(SERIAL_OFFSET, true);
      const headerType = this.#buffer[HEADER_TYPE_OFFSET];
      const page: OggPage = {
        continuesPacket: (headerType & CONTINUED_PACKET_FLAG) !== 0,
        lastPage: (headerType & END_OF_STREAM_FLAG) !== 0,
        granule: Number(view.getBigInt64(GRANULE_OFFSET, true)),
        lacing,
        body: this.#buffer.slice(bodyStart, bodyStart + bodyLength),
      };
      this.#buffer = this.#buffer.subarray(bodyStart + bodyLength);
      this.#serial ??= serial;
      if (serial === this.#serial) return page;
    }
  }

  #collectPackets(page: OggPage) {
    if (!page.continuesPacket) this.#partial = [];
    let start = 0;
    let end = 0;
    for (const size of page.lacing) {
      end += size;
      if (size === LACING_CONTINUES) continue;
      this.#partial.push(page.body.subarray(start, end));
      this.#ready.push({
        data: OggPacketReader.#join(this.#partial),
        granule: page.granule,
        lastPage: page.lastPage,
      });
      this.#partial = [];
      start = end;
    }
    if (start < end) this.#partial.push(page.body.subarray(start, end));
  }

  async #fill(bytes: number): Promise<boolean> {
    while (this.#buffer.length < bytes) {
      if (this.#fileOffset >= this.#file.size) return false;
      const chunk = new Uint8Array(
        await this.#file
          .slice(this.#fileOffset, this.#fileOffset + READ_BYTES)
          .arrayBuffer(),
      );
      this.#fileOffset += chunk.length;
      this.#onRead?.(this.#fileOffset);
      this.#buffer = OggPacketReader.#join([this.#buffer, chunk]);
    }
    return true;
  }

  static #startsWithCapture(bytes: Uint8Array) {
    return (
      bytes[0] === 0x4f &&
      bytes[1] === 0x67 &&
      bytes[2] === 0x67 &&
      bytes[3] === 0x53
    );
  }

  static #join(parts: Uint8Array[]): Uint8Array {
    if (parts.length === 1) return parts[0].slice();
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) {
      out.set(part, at);
      at += part.length;
    }
    return out;
  }
}
