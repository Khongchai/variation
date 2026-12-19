import { ByobFileReader } from "../../byob-file-reader";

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
  private _buffer: Uint8Array = new Uint8Array(0);
  private _fileOffset = 0;
  private _serial: number | null = null;
  private _partial: Uint8Array[] = [];
  private _ready: OggPacket[] = [];

  private readonly _reader: ByobFileReader;

  public constructor(
    private readonly _file: File,
    private readonly _onRead?: (bytesRead: number) => void,
  ) {
    this._reader = new ByobFileReader(_file, READ_BYTES);
  }

  public async next(): Promise<OggPacket | null> {
    while (this._ready.length === 0) {
      const page = await this._nextPage();
      if (!page) return null;
      this._collectPackets(page);
    }
    return this._ready.shift() ?? null;
  }

  private async _nextPage(): Promise<OggPage | null> {
    while (true) {
      if (!(await this._fill(PAGE_HEADER_BYTES))) return null;
      if (!OggPacketReader._startsWithCapture(this._buffer)) {
        throw new Error("Ogg page is missing its OggS capture pattern");
      }
      const segments = this._buffer[SEGMENT_COUNT_OFFSET];
      if (!(await this._fill(PAGE_HEADER_BYTES + segments))) return null;
      const lacing = this._buffer.slice(
        PAGE_HEADER_BYTES,
        PAGE_HEADER_BYTES + segments,
      );
      const bodyStart = PAGE_HEADER_BYTES + segments;
      const bodyLength = lacing.reduce((sum, size) => sum + size, 0);
      if (!(await this._fill(bodyStart + bodyLength))) return null;
      const view = new DataView(
        this._buffer.buffer,
        this._buffer.byteOffset,
        this._buffer.byteLength,
      );
      const serial = view.getUint32(SERIAL_OFFSET, true);
      const headerType = this._buffer[HEADER_TYPE_OFFSET];
      const page: OggPage = {
        continuesPacket: (headerType & CONTINUED_PACKET_FLAG) !== 0,
        lastPage: (headerType & END_OF_STREAM_FLAG) !== 0,
        granule: Number(view.getBigInt64(GRANULE_OFFSET, true)),
        lacing,
        body: this._buffer.slice(bodyStart, bodyStart + bodyLength),
      };
      this._buffer = this._buffer.subarray(bodyStart + bodyLength);
      this._serial ??= serial;
      if (serial === this._serial) return page;
    }
  }

  private _collectPackets(page: OggPage) {
    if (!page.continuesPacket) this._partial = [];
    let start = 0;
    let end = 0;
    for (const size of page.lacing) {
      end += size;
      if (size === LACING_CONTINUES) continue;
      this._partial.push(page.body.subarray(start, end));
      this._ready.push({
        data: OggPacketReader._join(this._partial),
        granule: page.granule,
        lastPage: page.lastPage,
      });
      this._partial = [];
      start = end;
    }
    if (start < end) this._partial.push(page.body.subarray(start, end));
  }

  private async _fill(bytes: number): Promise<boolean> {
    while (this._buffer.length < bytes) {
      if (this._fileOffset >= this._file.size) return false;
      const chunk = await this._reader.read();
      if (!chunk) return false;
      this._fileOffset += chunk.length;
      this._onRead?.(this._fileOffset);
      this._buffer = OggPacketReader._join([this._buffer, chunk]);
    }
    return true;
  }

  private static _startsWithCapture(bytes: Uint8Array) {
    return (
      bytes[0] === 0x4f &&
      bytes[1] === 0x67 &&
      bytes[2] === 0x67 &&
      bytes[3] === 0x53
    );
  }

  private static _join(parts: Uint8Array[]): Uint8Array {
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
